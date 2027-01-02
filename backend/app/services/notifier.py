import asyncio
import hashlib
import hmac
import json
import logging
import uuid
from datetime import UTC, datetime, timedelta
from functools import partial

import httpx
from sqlalchemy import event, or_
from sqlalchemy.orm import Session

from app.models import Integration, Notification, WebhookDelivery
from app.services import graph
from app.services.delivery_admin import CUT_RESENT, RESEND_CUT_WITHIN, TEST_EVENT, said_of, why_of
from app.services.email_sender import build_notification_email, send_email
from app.services.email_sender import is_configured as smtp_configured
from app.services.ws_manager import ws_manager

logger = logging.getLogger(__name__)

# Retry backoff in minutes: attempt 1→2, 2→3, 3→4, 4→5 retries
RETRY_BACKOFF_MINUTES = [1, 5, 30, 120, 360]
MAX_ATTEMPTS = len(RETRY_BACKOFF_MINUTES)

# Every event that is actually delivered. Subscribing is a plain membership test
# against this set, so an event nobody fires is a checkbox that does nothing and
# never says so — this is the one list the UI, the schemas and the external
# /api/v1/events endpoint all derive from, and a test pins each entry to a real
# fire site (ADR-0047).
NOTIFICATION_EVENTS = [
    "task.created",
    "task.status_changed",
    "task.todo",
    "task.in_progress",
    "task.done",
    "task.failed",
    "task.assigned",
    "task.deleted",
    "task.due_soon",
    "task.overdue",
    "comment.created",
    "rule.triggered",
    "project.created",
    "project.complete",
    "project.archived",
]

# What caused the change, as opposed to what happened. The same ``task.done`` means
# something different when a person ticked it off, when a rule flipped it, and when the
# scheduler aged it out; an integration that only wants human activity has no way to tell
# them apart from the event name alone. Sources are carried in the payload and each
# integration may narrow to a subset (ADR-0048).
NOTIFICATION_SOURCES = [
    "user",  # a person acting in the SPA
    "api",  # an external API key or the MCP server
    "rule",  # a workflow rule's own action
    "scheduler",  # the background loop (due dates, recurrence, digests)
    "webhook",  # an inbound CI/CD callback or issue-sync echo
    "assistant",  # the LLM assistant's tools
]
DEFAULT_SOURCE = "user"

# Pipeline sources (``_SOURCE_SUFFIX`` in task_mutations) are finer-grained than what a
# subscriber cares about: "bulk" and "node" are still a person clicking, "import" and
# "duplicate" are still that person's API call. Anything unmapped falls back to the
# default rather than inventing a source a subscriber cannot have selected.
_SOURCE_ALIASES = {
    "web": "user",
    "bulk": "user",
    "node": "user",
    "import": "api",
    "duplicate": "api",
    "pr": "webhook",
    "issue-sync": "webhook",
    "recurrence": "scheduler",
}


def normalize_source(source: str | None) -> str:
    """Map a pipeline source onto the subscribable vocabulary."""
    if not source:
        return DEFAULT_SOURCE
    if source in _SOURCE_ALIASES:
        return _SOURCE_ALIASES[source]
    return source if source in NOTIFICATION_SOURCES else DEFAULT_SOURCE


def _wants_source(integration: Integration, source: str) -> bool:
    """Whether an integration accepts this source.

    An empty or absent ``sources`` means "every source" — the pre-ADR-0048 behaviour, so
    existing integrations keep receiving exactly what they received before.
    """
    selected = getattr(integration, "sources", None)
    if not selected:
        return True
    return source in selected


def matching_integrations(
    db: Session,
    project: "graph.ProjectView | None",
    event: str,
    *,
    source: str = DEFAULT_SOURCE,
) -> list[Integration]:
    """Every active integration that would receive this event in this scope.

    Split out of ``_deliver`` so the same membership test answers two questions:
    "who is about to receive this" and "would anyone receive this at all". A caller that
    only wants the second must not have to send the event to find out (ADR-0054).

    An unscoped integration (project_id NULL) listens to every project. It has to be
    matched with IS NULL: ``project_id IN (:id, NULL)`` is never true for a NULL row,
    so the previous form silently delivered nothing to global integrations (ADR-0047).
    A node with no container has no scope at all, so only the global ones can match.
    """
    source = normalize_source(source)
    scope = (
        Integration.project_id.is_(None)
        if project is None
        else or_(Integration.project_id == project.id, Integration.project_id.is_(None))
    )
    integrations = db.query(Integration).filter(Integration.active == True, scope).all()
    return [i for i in integrations if event in i.events and _wants_source(i, source)]


def count_subscribers(
    db: Session,
    project: "graph.ProjectView | None",
    event: str,
    *,
    source: str = DEFAULT_SOURCE,
) -> int:
    """How many integrations would receive this event, without sending it."""
    return len(matching_integrations(db, project, event, source=source))


def subscriber_counts(db: Session, events: list[str], *, source: str = DEFAULT_SOURCE) -> dict[str, int]:
    """How many integrations subscribe to each event, in one pass over the table.

    The plural form of ``event_has_subscriber``, and scope-blind for the same reason: a
    global rule fires in every project. Serves the rule editor, where "fire an event" is
    the one action whose effect lands on another page entirely — without the count it
    reads as a button that does something, when it may reach nobody (ADR-0056).
    """
    source = normalize_source(source)
    active = db.query(Integration).filter(Integration.active == True).all()  # noqa: E712
    wanted = [i for i in active if _wants_source(i, source)]
    return {event: sum(1 for i in wanted if event in i.events) for event in events}


def event_has_subscriber(db: Session, event: str, *, source: str = DEFAULT_SOURCE) -> bool:
    """Whether *any* active integration subscribes to this event, in any project.

    Scope-blind on purpose: a global rule fires on tasks in every project, so "nobody in
    this project listens" is not enough to call the rule dead — only "nobody anywhere" is.
    """
    source = normalize_source(source)
    integrations = db.query(Integration).filter(Integration.active == True).all()
    return any(event in i.events and _wants_source(i, source) for i in integrations)


def _compute_progress(project: "graph.ProjectView", db: Session) -> tuple[int, int, float]:
    # Subtree scope, top-level tasks (ADR-0065): a notification reports the project at
    # the size the app shows it, nested containers included and subtasks not double-counted.
    tasks = graph.subtree_task_views(db, project.id, top_level_only=True)
    total = len(tasks)
    done = sum(1 for t in tasks if t.status == "done")
    progress = round(done / total * 100, 1) if total > 0 else 0.0
    return total, done, progress


def _build_headers(
    integration: Integration, body_bytes: bytes | None = None, delivery_id: str | None = None
) -> dict[str, str]:
    headers = {"Content-Type": "application/json"}

    # Authentication based on auth_type (new) or legacy type-based logic
    auth_type = getattr(integration, "auth_type", None) or "bearer"
    auth_config = getattr(integration, "auth_config", None) or {}

    # Signing and authentication are independent. They used to share one if/elif chain,
    # so a "webhook" integration matched the first branch and every auth_type below was
    # unreachable: the Basic username/password (or API key) typed into the UI was
    # accepted, stored, and then never sent (ADR-0051).
    if integration.type == "webhook" and integration.secret and body_bytes is not None:
        # HMAC-SHA256 signature (GitHub-style): X-Signature: sha256=<hex>
        sig = hmac.new(integration.secret.encode(), body_bytes, hashlib.sha256).hexdigest()
        headers["X-Signature"] = f"sha256={sig}"
        headers["X-Hub-Signature-256"] = f"sha256={sig}"

    if auth_type == "basic":
        # Basic auth from auth_config: {"username": "...", "password": "..."}
        import base64

        username = auth_config.get("username", "")
        password = auth_config.get("password", "") or integration.secret or ""
        creds = base64.b64encode(f"{username}:{password}".encode()).decode()
        headers["Authorization"] = f"Basic {creds}"
    elif auth_type == "api_key":
        # API key: configurable header name and value
        header_name = auth_config.get("header_name", "X-API-Key")
        header_value = auth_config.get("header_value", "") or integration.secret or ""
        headers[header_name] = header_value
    elif auth_type == "none":
        pass  # No auth
    elif integration.type != "webhook":
        # Default: bearer token (legacy behavior). Skipped for "webhook", where the same
        # field means the HMAC signing key — the UI labels it "Signing Secret" there —
        # and sending it as a bearer token would hand the receiver the key it is meant
        # to verify signatures with.
        if integration.secret:
            headers["Authorization"] = f"Bearer {integration.secret}"

    # Type-specific headers
    if integration.type == "drone":
        headers["X-Drone-Event"] = "custom"
        headers["X-Drone-Source"] = "shard"
    elif integration.type == "jenkins":
        headers["X-Jenkins-Source"] = "shard"
    elif integration.type == "github":
        headers["X-GitHub-Source"] = "shard"
    elif integration.type == "gitlab":
        headers["X-GitLab-Source"] = "shard"

    # Custom headers (user-defined key-value pairs)
    custom_headers = getattr(integration, "custom_headers", None)
    if custom_headers and isinstance(custom_headers, dict):
        for key, value in custom_headers.items():
            headers[str(key)] = str(value)

    headers["X-Shard-Event"] = "notification"
    if delivery_id:
        # The same on every attempt at one notification, so a receiver that was sent it
        # twice can tell (ADR-0203).
        headers["X-Shard-Delivery"] = delivery_id
    return headers


def _safe_headers_for_log(headers: dict, integration: Integration | None = None) -> dict:
    """Strip this integration's credentials before logging the request.

    ``authorization`` used to be the entire list, which was right when bearer was the only
    auth type. An ``api_key`` integration puts its key in whatever header the user named,
    and ``custom_headers`` is free-form — both were written to the delivery log in plaintext
    and served back out of it, defeating ADR-0063's withholding by a second path. The set of
    secret names is derived from the integration itself (``delivery_admin``), and the same
    derivation is applied again on read so rows written before this are covered too.
    """
    from app.services.delivery_admin import public_headers

    return public_headers(headers, integration)


# What an email delivery's ``error`` starts with. ``delivery_admin.reason_of`` reads the
# reason off it, so these are fixed strings.
MAIL_NOBODY = "No recipients configured"
MAIL_UNSET = "SMTP not configured"
MAIL_REFUSED = "SMTP send failed"


# ── Fired inside somebody else's transaction ─────────────────────────────────────────
#
# A call that creates many tasks leaves the one commit to its caller, and this module
# committed anyway: before each send, so a slow target never holds the write lock, and
# once per bell entry. With an integration listening, a batch that failed half way had
# already saved its first half and told the integration about it.

_HELD = "notifier.held"
_sending: set[asyncio.Task] = set()


def hold(db: Session) -> None:
    """Keep what is fired on ``db`` until the transaction it is in commits.

    The delivery rows and bell entries are written with the caller's work and land or
    vanish with it. The sends start once it has landed, each from a session of its own;
    a rollback drops them, so nobody is told about work that was never saved. Holding
    ends with that transaction.
    """
    if not event.contains(db, "after_commit", _landed):
        event.listen(db, "after_commit", _landed)
        event.listen(db, "after_rollback", _lost)
    db.info.setdefault(_HELD, [])


def _lost(db: Session) -> None:
    # Both hooks fire for a savepoint too; only the transaction itself decides.
    if not db.in_nested_transaction():
        db.info.pop(_HELD, None)


def _landed(db: Session) -> None:
    if db.in_nested_transaction():
        return
    held = db.info.pop(_HELD, None)
    if not held:
        return
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        logger.warning("%d notifications were held with no event loop to send them from", len(held))
        return
    task = loop.create_task(_send_held(held))
    _sending.add(task)
    task.add_done_callback(_sending.discard)


async def _send_held(held: list[tuple]) -> None:
    """Send what a committed transaction left waiting.

    A row written inside a savepoint that was rolled back is not there any more, so each
    delivery is looked up first. Webhooks go side by side as they always have, mails one
    after another, and the bell is told once.
    """
    from app.database import SessionLocal

    try:
        bells = [entry_id for kind, entry_id, *_ in held if kind == "bell"]
        if bells:
            await ws_manager.broadcast("notification.new", {"id": bells[-1]})
        with SessionLocal() as db:
            mails = []
            for kind, delivery_id, *send in held:
                if kind == "bell" or db.get(WebhookDelivery, delivery_id) is None:
                    continue
                if kind == "mail":
                    mails.append(delivery_id)
                    continue
                task = asyncio.create_task(send[0]())
                _sending.add(task)
                task.add_done_callback(_sending.discard)
            for delivery_id in mails:
                delivery = db.get(WebhookDelivery, delivery_id)
                integration = db.get(Integration, delivery.integration_id)
                if integration is not None:
                    await _dispatch_email(db, integration, delivery.event, delivery.payload, delivery)
    except Exception:
        logger.exception("Could not send held notifications")


async def _dispatch_email(
    db: Session,
    integration: Integration,
    event: str,
    payload: dict,
    delivery: WebhookDelivery | None = None,
) -> bool:
    """Send one notification by email and log it like a webhook delivery (ADR-0188).

    "Arrived" means the mail server took it. With nobody to send to, or no mail server
    set up, trying again changes nothing, so the row is given up at once. On a held
    session (``hold``) the row is only written, and answered as the webhook path answers
    a send it has started.
    """
    recipients = [addr.strip() for addr in (integration.email_to or "").split(",") if addr.strip()]
    if delivery is None:
        delivery = WebhookDelivery(
            integration_id=integration.id,
            event=event,
            payload=payload,
            request_url="mailto:" + ",".join(recipients),
            request_headers={},
            attempt=1,
            status="pending",
        )
        db.add(delivery)
        held = db.info.get(_HELD)
        if held is not None:
            db.flush()
            held.append(("mail", delivery.id))
            return True
    # Committed before the send, as the webhook path does: a mail server that takes its ten
    # seconds must not hold SQLite's write lock for them.
    db.commit()

    now = datetime.now(UTC)
    hopeless = MAIL_NOBODY if not recipients else None if smtp_configured() else MAIL_UNSET
    sent = False
    if not hopeless:
        prefix = integration.email_subject_prefix or "[Shard]"
        subject, html = build_notification_email(event, payload, prefix)
        # send_email blocks on the socket, so it runs off the event loop.
        sent = await asyncio.to_thread(send_email, recipients, subject, html)
    if sent:
        delivery.status = "success"
        delivery.delivered_at = now
        delivery.error = None
        delivery.next_retry_at = None
    elif hopeless or delivery.event == TEST_EVENT or delivery.attempt >= MAX_ATTEMPTS:
        delivery.status = "dead"
        delivery.error = hopeless or MAIL_REFUSED
        delivery.next_retry_at = None
    else:
        delivery.status = "failed"
        delivery.error = MAIL_REFUSED
        delivery.next_retry_at = now + timedelta(minutes=RETRY_BACKOFF_MINUTES[delivery.attempt - 1])
    db.commit()
    if not sent:
        logger.warning("Email for %s not sent (attempt %d): %s", integration.name, delivery.attempt, delivery.error)
    return sent


async def _dispatch_webhook(
    db: Session,
    integration: Integration,
    event: str,
    payload: dict,
    delivery: WebhookDelivery | None = None,
    background: bool = False,
) -> bool:
    """Send one webhook request, create/update delivery log, return success.

    If background=True, the HTTP call is fired as an asyncio task that uses
    its own DB session, so the caller's request is not blocked by slow targets.
    """
    body_bytes = json.dumps(payload, separators=(",", ":")).encode()
    # Named before the row is written: the id goes out with the request it logs.
    delivery_id = delivery.id if delivery is not None else str(uuid.uuid4())
    headers = _build_headers(integration, body_bytes, delivery_id)

    if delivery is None:
        delivery = WebhookDelivery(
            id=delivery_id,
            integration_id=integration.id,
            event=event,
            payload=payload,
            request_url=integration.url,
            request_headers=_safe_headers_for_log(headers, integration),
            attempt=1,
            status="pending",
        )
        db.add(delivery)
        db.flush()

    if background:
        # Read before the commit, which expires both rows.
        send = partial(
            _send_webhook_background,
            delivery.id,
            integration.url,
            body_bytes,
            headers,
            integration.name,
            integration.type,
            delivery.attempt,
        )
        held = db.info.get(_HELD)
        if held is not None:
            held.append(("hook", delivery.id, send))
            return True
        db.commit()
        asyncio.create_task(send())
        return True

    return await _send_webhook_inline(db, delivery, integration, body_bytes, headers)


async def _send_webhook_background(
    delivery_id: str,
    url: str,
    body_bytes: bytes,
    headers: dict,
    name: str,
    itype: str,
    attempt: int,
) -> None:
    """Execute webhook HTTP call in background with its own DB session."""
    from app.database import SessionLocal

    now = datetime.now(UTC)
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(url, content=body_bytes, headers=headers)

        with SessionLocal() as bg_db:
            delivery = bg_db.query(WebhookDelivery).filter(WebhookDelivery.id == delivery_id).first()
            if not delivery:
                return
            delivery.status_code = resp.status_code
            delivery.response_body = resp.text[:2048]
            if resp.is_success:
                delivery.status = "success"
                delivery.delivered_at = now
                # Arrived, so the scheduler has nothing left to try.
                delivery.next_retry_at = None
                logger.info("Notified %s [%s] → %s", name, itype, resp.status_code)
            else:
                delivery.error = f"HTTP {resp.status_code}"
                if delivery.attempt >= MAX_ATTEMPTS:
                    delivery.status = "dead"
                    delivery.next_retry_at = None
                else:
                    delivery.status = "failed"
                    backoff = RETRY_BACKOFF_MINUTES[delivery.attempt - 1]
                    delivery.next_retry_at = now + timedelta(minutes=backoff)
                logger.warning("Failed to notify %s (attempt %d): HTTP %s", name, attempt, resp.status_code)
            bg_db.commit()
    except httpx.HTTPError as exc:
        with SessionLocal() as bg_db:
            delivery = bg_db.query(WebhookDelivery).filter(WebhookDelivery.id == delivery_id).first()
            if not delivery:
                return
            delivery.error = (str(exc) or type(exc).__name__)[:500]
            if delivery.attempt >= MAX_ATTEMPTS:
                delivery.status = "dead"
                delivery.next_retry_at = None
            else:
                delivery.status = "failed"
                backoff = RETRY_BACKOFF_MINUTES[delivery.attempt - 1]
                delivery.next_retry_at = now + timedelta(minutes=backoff)
            bg_db.commit()
        logger.warning("Failed to notify %s (attempt %d): %s", name, attempt, exc)
    except Exception as exc:
        logger.error("Unexpected error dispatching webhook to %s: %s", name, exc)


async def _send_webhook_inline(
    db: Session,
    delivery: WebhookDelivery,
    integration: Integration,
    body_bytes: bytes,
    headers: dict,
) -> bool:
    """Execute webhook HTTP call inline (used for test/retry where caller needs result)."""
    now = datetime.now(UTC)
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(integration.url, content=body_bytes, headers=headers)
        delivery.status_code = resp.status_code
        delivery.response_body = resp.text[:2048]
        if resp.is_success:
            delivery.status = "success"
            delivery.delivered_at = now
            delivery.error = None
            delivery.next_retry_at = None
            db.commit()
            logger.info("Notified %s [%s] → %s", integration.name, integration.type, resp.status_code)
            return True
        else:
            raise httpx.HTTPStatusError(f"HTTP {resp.status_code}", request=resp.request, response=resp)
    except httpx.HTTPError as exc:
        delivery.error = (str(exc) or type(exc).__name__)[:500]
        # A test is asked once: nothing sends it again by itself (ADR-0190).
        if delivery.event == TEST_EVENT or delivery.attempt >= MAX_ATTEMPTS:
            delivery.status = "dead"
            delivery.next_retry_at = None
        else:
            delivery.status = "failed"
            backoff = RETRY_BACKOFF_MINUTES[delivery.attempt - 1]
            delivery.next_retry_at = now + timedelta(minutes=backoff)
        db.commit()
        logger.warning("Failed to notify %s (attempt %d): %s", integration.name, delivery.attempt, exc)
        return False


async def fire_notifications(
    db: Session,
    task: "graph.TaskView",
    event: str,
    *,
    source: str = DEFAULT_SOURCE,
    actor: str | None = None,
    trigger_rules: bool = True,
) -> int:
    """Fire a task-scoped event to every integration subscribed to it.

    ``source`` says what caused the change — a person, an API client, a rule, the
    scheduler. Subscribers can filter on it, so "notify me about task.done, but not the
    ones a rule did" is a subscription setting rather than a hardcoded policy (ADR-0048).

    Returns how many integrations matched, so a caller can tell "delivered" from
    "delivered to nobody" — an event with no subscriber is the silent empty set this
    module keeps producing (ADR-0047), and only the caller knows whether that is worth
    reporting.

    ``trigger_rules=False`` is for events a rule itself caused: they still notify and log,
    but must not trigger another rule (ADR-0048/0106).
    """
    project: graph.ProjectView | None = graph.project_of_task(db, task.id)
    if project is None:
        return 0
    return await _deliver(db, project, event, task=task, source=source, actor=actor, trigger_rules=trigger_rules)


async def fire_project_notifications(
    db: Session,
    project: "graph.ProjectView",
    event: str,
    *,
    source: str = DEFAULT_SOURCE,
    actor: str | None = None,
    trigger_rules: bool = True,
) -> int:
    """Fire an event that belongs to the project itself and has no task.

    ``project.created`` and ``project.archived`` have no task to hang off, so the
    payload omits the ``task`` key entirely rather than inventing a placeholder;
    consumers must treat it as optional (ADR-0047).
    """
    return await _deliver(db, project, event, task=None, source=source, actor=actor, trigger_rules=trigger_rules)


async def fire_node_notifications(
    db: Session,
    node,
    event: str,
    *,
    source: str = DEFAULT_SOURCE,
    actor: str | None = None,
    trigger_rules: bool = True,
) -> int:
    """Fire an event for a node that is neither a task nor a project (ADR-0049).

    A rule can now trigger on any node, so its ``fire_event`` action needs somewhere to
    deliver. The node's nearest container becomes the scope when it has one; otherwise
    the event is unscoped and only global integrations hear it.
    """
    project = graph.container_of_node(db, node.id)
    return await _deliver(
        db, project, event, task=None, node=node, source=source, actor=actor, trigger_rules=trigger_rules
    )


async def _deliver(
    db: Session,
    project: "graph.ProjectView | None",
    event: str,
    *,
    task: "graph.TaskView | None",
    node=None,
    source: str = DEFAULT_SOURCE,
    actor: str | None = None,
    trigger_rules: bool = True,
) -> int:
    source = normalize_source(source)

    payload = {
        "event": event,
        "source": source,
        "actor": actor,
        "timestamp": datetime.now(UTC).isoformat(),
    }
    if project is not None:
        total, done, progress = _compute_progress(project, db)
        payload["project"] = {
            "id": project.id,
            "name": project.name,
            "status": project.status,
            "progress": progress,
            "total_tasks": total,
            "done_tasks": done,
        }
    if task is not None:
        payload["task"] = {
            "id": task.id,
            "title": task.title,
            "status": task.status,
            "priority": task.priority,
        }
    if node is not None:
        payload["node"] = {
            "id": node.id,
            "type": node.type,
            "title": node.title,
            "status": node.status,
        }

    matching = matching_integrations(db, project, event, source=source)

    if matching:
        email_integrations = [i for i in matching if i.type == "email"]
        webhook_integrations = [i for i in matching if i.type != "email"]

        # Send email notifications
        for integration in email_integrations:
            await _dispatch_email(db, integration, event, payload)

        # Send webhook notifications with delivery logging (background — non-blocking)
        for integration in webhook_integrations:
            await _dispatch_webhook(db, integration, event, payload, background=True)

        # Create in-app notification (project-scoped; a node with no container has no feed)
        if project is not None:
            _create_notification(db, event, task, project)

    # Whether a rule cares about this event and whether any integration does are unrelated
    # questions (ADR-0106): the rule trigger runs even when ``matching`` is empty, which is
    # why this cannot live inside the ``if matching`` branch above.
    if trigger_rules:
        subject = task if task is not None else node
        if subject is None and project is not None:
            subject = graph.get_node(db, project.id)
        if subject is not None:
            # Deferred import: rules_engine deferred-imports this module the other way
            # (``_fire``), so a module-level import here would be circular.
            from app.services.rules_engine import run_rules

            await run_rules(db, event, subject, {})

    return len(matching)


_EVENT_MESSAGES = {
    "task.done": lambda t, p: (f'Task "{t.title}" completed in {p.name}', f"/projects/{p.id}"),
    "task.failed": lambda t, p: (f'Task "{t.title}" failed in {p.name}', f"/projects/{p.id}"),
    "task.due_soon": lambda t, p: (f'Task "{t.title}" is due soon', f"/projects/{p.id}"),
    "task.overdue": lambda t, p: (f'Task "{t.title}" is overdue', f"/projects/{p.id}"),
    "task.deleted": lambda t, p: (f'Task "{t.title}" was deleted from {p.name}', f"/projects/{p.id}"),
    "comment.created": lambda t, p: (f'New comment on "{t.title}"', f"/projects/{p.id}"),
    "rule.triggered": lambda t, p: (f'Automation ran on "{t.title}"', f"/projects/{p.id}"),
    "project.complete": lambda t, p: (f'All tasks in "{p.name}" are done!', f"/projects/{p.id}"),
    "project.created": lambda t, p: (f'Project "{p.name}" was created', f"/projects/{p.id}"),
    "project.archived": lambda t, p: (f'Project "{p.name}" was archived', f"/projects/{p.id}"),
}


def _create_notification(db: Session, event: str, task: "graph.TaskView | None", project: "graph.ProjectView") -> None:
    factory = _EVENT_MESSAGES.get(event)
    if not factory:
        return
    message, link = factory(task, project)
    notif = Notification(
        type=event,
        message=message,
        link=link,
        project_id=project.id,
        task_id=task.id if task is not None else None,
    )
    db.add(notif)
    held = db.info.get(_HELD)
    if held is not None:
        db.flush()
        held.append(("bell", notif.id))
        return
    db.commit()
    # Fire-and-forget broadcast (don't await — this is called from sync context too)
    import asyncio

    try:
        loop = asyncio.get_event_loop()
        if loop.is_running():
            loop.create_task(ws_manager.broadcast("notification.new", {"id": notif.id}))
    except Exception:
        pass


async def retry_delivery(db: Session, delivery: WebhookDelivery) -> bool:
    """Re-send a specific delivery (for manual retry or scheduler retry)."""
    integration = db.query(Integration).filter(Integration.id == delivery.integration_id).first()
    if not integration:
        delivery.status = "dead"
        delivery.error = "Integration no longer exists"
        db.commit()
        return False

    delivery.attempt += 1
    delivery.status = "pending"
    delivery.error = None
    delivery.status_code = None
    delivery.response_body = None
    db.flush()

    if integration.type == "email":
        return await _dispatch_email(db, integration, delivery.event, delivery.payload, delivery)
    return await _dispatch_webhook(db, integration, delivery.event, delivery.payload, delivery)


async def resend_cut(db: Session, *, before: datetime) -> int:
    """Send again, once, each webhook a restart cut off (ADR-0203). Returns how many.

    ``before`` is when this process started: a row still pending from earlier belongs to a
    process that is gone. Nobody knows whether those arrived, so a receiver may get one
    twice, and ``X-Shard-Delivery`` is how it can tell. From here on it is an ordinary
    attempt: one that fails waits for the hourly retry like any other.

    Left for a person: an email, which carries nothing a reader could tell a second copy
    by, a test, a place switched off, and anything older than a day.
    """
    cut = (
        db.query(WebhookDelivery.id)
        .join(Integration, Integration.id == WebhookDelivery.integration_id)
        .filter(
            WebhookDelivery.status == "pending",
            WebhookDelivery.error.is_(None),
            WebhookDelivery.event != TEST_EVENT,
            WebhookDelivery.created_at < before,
            WebhookDelivery.created_at >= before - RESEND_CUT_WITHIN,
            Integration.active == True,
            Integration.type != "email",
        )
        .order_by(WebhookDelivery.created_at, WebhookDelivery.id)
        .all()
    )
    sent = 0
    for (delivery_id,) in cut:
        # Claimed and committed before the send: whoever gets here second finds it taken,
        # and no write lock is held while a slow target answers.
        claimed = (
            db.query(WebhookDelivery)
            .filter(
                WebhookDelivery.id == delivery_id,
                WebhookDelivery.status == "pending",
                WebhookDelivery.error.is_(None),
            )
            .update(
                {WebhookDelivery.error: CUT_RESENT, WebhookDelivery.attempt: WebhookDelivery.attempt + 1},
                synchronize_session=False,
            )
        )
        db.commit()
        if not claimed:
            continue
        sent += 1
        try:
            delivery = db.get(WebhookDelivery, delivery_id)
            integration = db.get(Integration, delivery.integration_id)
            await _dispatch_webhook(db, integration, delivery.event, delivery.payload, delivery)
        except Exception:
            db.rollback()
            logger.exception("Could not send delivery %s again", delivery_id)
    if sent:
        logger.info("Sent again %d webhook deliveries a restart had cut off", sent)
    return sent


async def fire_test_notification(integration: Integration, db: Session | None = None) -> dict:
    payload = {
        "event": "test",
        "message": "This is a test notification from Shard.",
        "integration": {"id": integration.id, "name": integration.name, "type": integration.type},
        "project": {"name": "Test Project", "progress": 75.0, "total_tasks": 4, "done_tasks": 3},
        "task": {"title": "Test Task", "status": "done", "priority": "high"},
        "source": "test",
        "actor": None,
        "timestamp": datetime.now(UTC).isoformat(),
    }

    def missed(error: str, status_code: int | None = None) -> dict:
        # ``why`` is the reason as the delivery log names it, so a page has a sentence for
        # it; ``error`` stays for a caller that wants the text itself.
        return {"success": False, "error": error, "why": why_of(status_code, error)}

    if integration.type == "email":
        recipients = [addr.strip() for addr in (integration.email_to or "").split(",") if addr.strip()]
        # Nothing is logged for these two: no mail was attempted.
        if not recipients:
            return missed("No recipients configured")
        if not smtp_configured():
            return missed("SMTP not configured (set SMTP_HOST and SMTP_FROM env vars)")
        if db:
            # Logged like any other, so the delivery page shows the test arriving.
            ok = await _dispatch_email(db, integration, TEST_EVENT, payload)
            return {"success": ok, "recipients": recipients} if ok else missed("SMTP send failed")
        prefix = integration.email_subject_prefix or "[Shard]"
        subject, html = build_notification_email(TEST_EVENT, payload, prefix)
        # Reachable from a request handler, so keep the blocking SMTP call off the
        # event loop — same as fire_notifications does above.
        ok = await asyncio.to_thread(send_email, recipients, subject, html)
        return {"success": ok, "recipients": recipients} if ok else missed("SMTP send failed")

    if db:
        success = await _dispatch_webhook(db, integration, TEST_EVENT, payload)
        # The answer is on the row the attempt just wrote: say it, so the page can.
        row = (
            db.query(WebhookDelivery)
            .filter(WebhookDelivery.integration_id == integration.id, WebhookDelivery.event == TEST_EVENT)
            .order_by(WebhookDelivery.created_at.desc())
            .first()
        )
        code = row.status_code if row else None
        if success:
            return {"success": True, "status_code": code}
        got = {**missed((row.error if row else None) or "No response", code), "status_code": code}
        said = said_of(row.response_body) if row else None
        return {**got, "said": said} if said else got

    try:
        body_bytes = json.dumps(payload, separators=(",", ":")).encode()
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                integration.url,
                content=body_bytes,
                headers=_build_headers(integration, body_bytes),
            )
        return {"success": True, "status_code": resp.status_code, "body": resp.text[:200]}
    except httpx.HTTPError as exc:
        return missed(str(exc))
