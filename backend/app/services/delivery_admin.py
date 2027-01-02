"""Webhook delivery logs: read, retry, purge — for both doors (ADR-0085).

An agent that can create an outbound integration (``/api/v1/subscriptions`` since long
before this, every integration since ADR-0085) could not see whether a single delivery had
ever succeeded. Configuring a callback and being unable to read its delivery log is half a
capability: the failure mode of a webhook is silence, and silence is exactly what you
cannot detect from the sending side without this.

It also carries the redaction that ``request_headers`` needed before this log could be
served to an API key at all — see ``public_headers``.
"""

import json
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

from sqlalchemy.orm import Session

from app.models import Integration, WebhookDelivery
from app.services.errors import Invalid, NotFound

# Header names that are a credential wherever they appear. `authorization` was the whole
# list, and it was the whole list back when `auth_type` only meant bearer.
_ALWAYS_SECRET = ("authorization",)

REDACTED = "***"

# What the delivery page draws and what a bulk re-send reaches back over (ADR-0186).
WINDOW_DAYS = 14
# A test asks "can this place be reached right now". It is logged, so its answer can be
# looked up, but it is not a notification: it has no part in how a place stands, it is not
# tried again, and sending a place's misses again leaves it alone (ADR-0190).
TEST_EVENT = "test"
# A request is given ten seconds. A row still pending well after that was cut off by a
# restart: nobody knows whether it arrived. A webhook is sent again once when Shard is back
# (ADR-0203); what still reads as cut after that waits for a person.
STALE_AFTER = timedelta(minutes=2)
# How old a cut delivery may be and still be sent again by itself. Later than this its news
# is no longer news, and whoever still wants it there can say so on the page.
RESEND_CUT_WITHIN = timedelta(days=1)
# Written on the row before that one send, so a second restart in the middle of it finds
# the row already had its turn.
CUT_RESENT = "Interrupted by a restart and sent again"


def _aware(moment: datetime | None) -> datetime | None:
    """SQLite hands back naive datetimes; they were written in UTC."""
    return moment if moment is None or moment.tzinfo else moment.replace(tzinfo=UTC)


def state_of(delivery, now: datetime | None = None) -> str:
    """How one delivery stands: ``ok``, ``again`` (will be retried), ``gave`` (given up),
    ``cut`` (interrupted, outcome unknown) or ``sending``."""
    if delivery.status == "success":
        return "ok"
    if delivery.status == "pending":
        return "cut" if _aware(delivery.created_at) < (now or datetime.now(UTC)) - STALE_AFTER else "sending"
    # A test is never tried again, whatever a row from before that rule still says.
    waiting = delivery.status == "failed" and delivery.next_retry_at and delivery.event != TEST_EVENT
    return "again" if waiting else "gave"


def why_of(status_code: int | None, error: str | None) -> str:
    """Why an attempt did not arrive, read from the answer or the error it left."""
    # An email (ADR-0188): nobody to send to, no mail server set up, or the server said no.
    error = error or ""
    if error.startswith("No recipients"):
        return "nobody"
    if error.startswith("SMTP"):
        return "nomail" if error.startswith("SMTP not configured") else "mail"
    if status_code:
        if status_code in (401, 403):
            return "key"
        if status_code in (404, 410):
            return "gone"
        if status_code == 429:
            return "busy"
        if 300 <= status_code < 400:
            return "moved"
        return "down" if status_code >= 500 else "body"
    return "slow" if "timeout" in error.lower().replace("timed out", "timeout") else "lost"


def reason_of(delivery, state: str | None = None) -> str | None:
    """Why a delivery did not arrive, as one of a fixed set the page has a sentence for."""
    state = state or state_of(delivery)
    if state in ("ok", "sending"):
        return None
    if state == "cut":
        return "cut"
    return why_of(delivery.status_code, delivery.error)


def said_of(body: str | None) -> str | None:
    """The one line of a target's answer worth quoting, when it sent a readable one."""
    try:
        answer = json.loads(body or "")
    except ValueError:
        return None
    if not isinstance(answer, dict):
        return None
    for key in ("error", "message", "detail", "description"):
        if isinstance(answer.get(key), str) and answer[key].strip():
            return answer[key].strip()[:120]
    return None


def secret_header_names(integration: Integration | None) -> set[str]:
    """Which of an outgoing request's headers carry this integration's credentials.

    Derived from the integration rather than matched against a list of likely names, because
    the user chooses the names: ``auth_type="api_key"`` puts the key in whatever
    ``auth_config["header_name"]`` says (``X-API-Key`` only by default), and
    ``custom_headers`` is a free-form dict somebody may well have put a token in.

    ADR-0063 withholds ``auth_config`` and ``custom_headers`` when an integration is read.
    The delivery log then stored the *resulting headers* verbatim and served them — the same
    credential leaving by a second path, which is the shape ADR-0059 and ADR-0063 each found
    once already.
    """
    names = set(_ALWAYS_SECRET)
    if integration is None:
        return names
    auth_config = getattr(integration, "auth_config", None) or {}
    if getattr(integration, "auth_type", None) == "api_key":
        names.add(str(auth_config.get("header_name") or "X-API-Key").lower())
    for key in getattr(integration, "custom_headers", None) or {}:
        names.add(str(key).lower())
    return names


def public_headers(headers: dict | None, integration: Integration | None) -> dict:
    """The servable view of a delivery's request headers.

    Applied on read, not only on write, so rows recorded before this rule existed are
    redacted too. A log is written once and read forever; fixing only the writer would leave
    every historical row leaking.
    """
    if not headers:
        return headers or {}
    secret = secret_header_names(integration)
    return {k: (REDACTED if k.lower() in secret else v) for k, v in headers.items()}


def _redacted(db: Session, deliveries: list[WebhookDelivery]) -> list[WebhookDelivery]:
    """Blank the credential headers on the way out. Mutates the loaded instances, so the
    caller must not commit after calling this — every consumer here is a read."""
    ids = {d.integration_id for d in deliveries}
    by_id = {i.id: i for i in db.query(Integration).filter(Integration.id.in_(ids)).all()} if ids else {}
    now = datetime.now(UTC)
    for d in deliveries:
        d.request_headers = public_headers(d.request_headers, by_id.get(d.integration_id))
        d.state = state_of(d, now)
        d.why = reason_of(d, d.state)
    return deliveries


def _require_integration(db: Session, integration_id: str) -> Integration:
    integration = db.query(Integration).filter(Integration.id == integration_id).first()
    if not integration:
        raise NotFound("Integration not found")
    return integration


def list_deliveries(
    db: Session,
    *,
    integration_id: str | None = None,
    status: str | None = None,
    event: str | None = None,
    status_code: int | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    limit: int = 50,
    offset: int = 0,
    require_integration: bool = False,
    among: list[str] | None = None,
) -> list[WebhookDelivery]:
    if require_integration and integration_id:
        _require_integration(db, integration_id)
    q = db.query(WebhookDelivery)
    if among is not None:
        # A key that may not see every integration: only the deliveries of those it may.
        q = q.filter(WebhookDelivery.integration_id.in_(among))
    if integration_id:
        q = q.filter(WebhookDelivery.integration_id == integration_id)
    if status:
        # Several at once, since "did not arrive" is three of them.
        q = q.filter(WebhookDelivery.status.in_([part.strip() for part in status.split(",") if part.strip()]))
    if event:
        q = q.filter(WebhookDelivery.event == event)
    if status_code:
        q = q.filter(WebhookDelivery.status_code == status_code)
    if since:
        q = q.filter(WebhookDelivery.created_at >= since)
    if until:
        q = q.filter(WebhookDelivery.created_at <= until)
    rows = q.order_by(WebhookDelivery.created_at.desc()).offset(offset).limit(limit).all()
    return _redacted(db, rows)


def get_delivery(db: Session, delivery_id: str) -> WebhookDelivery:
    delivery = db.query(WebhookDelivery).filter(WebhookDelivery.id == delivery_id).first()
    if not delivery:
        raise NotFound("Delivery not found")
    return _redacted(db, [delivery])[0]


def health(db: Session, integration_id: str) -> dict:
    """Delivery health for one integration over the last 7 days."""
    _require_integration(db, integration_id)
    cutoff = datetime.now(UTC) - timedelta(days=7)
    deliveries = (
        db.query(WebhookDelivery)
        .filter(
            WebhookDelivery.integration_id == integration_id,
            WebhookDelivery.created_at >= cutoff,
            WebhookDelivery.event != TEST_EVENT,
        )
        .all()
    )
    total = len(deliveries)
    successes = sum(1 for d in deliveries if d.status == "success")
    failures = sum(1 for d in deliveries if d.status in ("failed", "dead"))
    last_success = (
        db.query(WebhookDelivery)
        .filter(
            WebhookDelivery.integration_id == integration_id,
            WebhookDelivery.status == "success",
            WebhookDelivery.event != TEST_EVENT,
        )
        .order_by(WebhookDelivery.delivered_at.desc())
        .first()
    )
    settled = [d for d in deliveries if d.status == "success" and d.delivered_at and d.created_at]
    avg_latency_ms = (
        int(sum((d.delivered_at - d.created_at).total_seconds() * 1000 for d in settled) / len(settled))
        if settled
        else None
    )
    return {
        "integration_id": integration_id,
        "period_days": 7,
        "total_deliveries": total,
        "successes": successes,
        "failures": failures,
        "dead": sum(1 for d in deliveries if d.status == "dead"),
        "success_rate": round(successes / total * 100, 1) if total > 0 else 0.0,
        "avg_latency_ms": avg_latency_ms,
        "last_success_at": last_success.delivered_at.isoformat()
        if last_success and last_success.delivered_at
        else None,
    }


def summary(db: Session, *, days: int = WINDOW_DAYS, allowed=None) -> dict:
    """Every place Shard sends to and how each delivery to it stood, oldest first.

    This is what "does it arrive" is read from, by the page and by an agent alike: the
    rows are small (no payload, no headers), so two weeks of them is one answer.
    ``allowed`` narrows the integrations, for a key that may not see all of them.
    """
    now = datetime.now(UTC)
    since = now - timedelta(days=days)
    integrations = [
        i for i in db.query(Integration).order_by(Integration.created_at, Integration.id) if not allowed or allowed(i)
    ]
    rows = (
        db.query(
            WebhookDelivery.id,
            WebhookDelivery.integration_id,
            WebhookDelivery.event,
            WebhookDelivery.status,
            WebhookDelivery.status_code,
            WebhookDelivery.error,
            WebhookDelivery.attempt,
            WebhookDelivery.next_retry_at,
            WebhookDelivery.created_at,
            WebhookDelivery.delivered_at,
        )
        .filter(WebhookDelivery.created_at >= since)
        .order_by(WebhookDelivery.created_at, WebhookDelivery.id)
        .all()
    )
    sent: dict[str, list[dict]] = {}
    tests: dict[str, int] = {}
    for row in rows:
        state = state_of(row, now)
        if state == "sending":
            continue
        if row.event == TEST_EVENT:
            tests[row.integration_id] = tests.get(row.integration_id, 0) + 1
            continue
        sent.setdefault(row.integration_id, []).append(
            {
                "id": row.id,
                "event": row.event,
                "at": _aware(row.created_at).isoformat(),
                "state": state,
                "why": reason_of(row, state),
                "tries": row.attempt,
                "delivered_at": _aware(row.delivered_at).isoformat() if state == "ok" and row.delivered_at else None,
            }
        )
    places = []
    for integration in integrations:
        mine = sent.get(integration.id, [])
        place = {
            "id": integration.id,
            "name": integration.name,
            "kind": "off" if not integration.active else "mail" if integration.type == "email" else "web",
            "host": urlsplit(integration.url or "").hostname,
            "events": list(integration.events or []),
            "sent": mine,
            # Tests in the window: in the log, in no reading of how the place stands.
            "tests": tests.get(integration.id, 0),
            "since": None,
            "code": None,
            "said": None,
        }
        missed = [x for x in mine if x["state"] != "ok"]
        if missed:
            last = db.query(WebhookDelivery).filter(WebhookDelivery.id == missed[-1]["id"]).first()
            place["code"], place["said"] = last.status_code, said_of(last.response_body)
        # Not arriving since before the window began: say since when, not "for two weeks".
        if mine and mine[0]["state"] != "ok":
            of_place = db.query(WebhookDelivery.created_at).filter(
                WebhookDelivery.integration_id == integration.id, WebhookDelivery.event != TEST_EVENT
            )
            arrived = (
                of_place.filter(WebhookDelivery.status == "success", WebhookDelivery.created_at < since)
                .order_by(WebhookDelivery.created_at.desc())
                .first()
            )
            after = of_place.filter(WebhookDelivery.created_at > arrived[0]) if arrived else of_place
            first = after.order_by(WebhookDelivery.created_at).first()
            if first and _aware(first[0]) < since:
                place["since"] = _aware(first[0]).isoformat()
        places.append(place)
    return {"days": days, "now": now.isoformat(), "places": places}


def _can_resend(delivery: WebhookDelivery, now: datetime) -> bool:
    return delivery.status in ("failed", "dead") or state_of(delivery, now) == "cut"


async def retry(db: Session, delivery_id: str) -> WebhookDelivery:
    from app.services.notifier import retry_delivery

    delivery = db.query(WebhookDelivery).filter(WebhookDelivery.id == delivery_id).first()
    if not delivery:
        raise NotFound("Delivery not found")
    if not _can_resend(delivery, datetime.now(UTC)):
        raise Invalid("Only failed, dead or interrupted deliveries can be retried")
    delivery.attempt = 0  # a manual retry starts the backoff over
    await retry_delivery(db, delivery)
    db.refresh(delivery)
    return _redacted(db, [delivery])[0]


async def retry_all(db: Session, integration_id: str, *, days: int = WINDOW_DAYS) -> dict:
    """Send again what did not arrive in the window, oldest first, stopping at the first
    that fails: a target that is still down is not sent the rest one timeout at a time."""
    from app.services.notifier import retry_delivery

    _require_integration(db, integration_id)
    now = datetime.now(UTC)
    due = [
        d
        for d in db.query(WebhookDelivery)
        .filter(
            WebhookDelivery.integration_id == integration_id,
            WebhookDelivery.status.in_(["failed", "dead", "pending"]),
            WebhookDelivery.event != TEST_EVENT,
            WebhookDelivery.created_at >= now - timedelta(days=days),
        )
        .order_by(WebhookDelivery.created_at, WebhookDelivery.id)
        .all()
        if _can_resend(d, now)
    ]
    succeeded = 0
    why = None
    for delivery in due:
        delivery.attempt = 0
        if not await retry_delivery(db, delivery):
            db.refresh(delivery)
            why = reason_of(delivery)
            break
        succeeded += 1
    stopped = succeeded < len(due)
    return {
        "retried": succeeded + stopped,
        "succeeded": succeeded,
        "failed": int(stopped),
        "stopped": stopped,
        "remaining": len(due) - succeeded,
        "why": why,
    }


def purge(db: Session, *, older_than_days: int = 30, status: str | None = None) -> None:
    cutoff = datetime.now(UTC) - timedelta(days=older_than_days)
    q = db.query(WebhookDelivery).filter(WebhookDelivery.created_at < cutoff)
    if status:
        q = q.filter(WebhookDelivery.status == status)
    # `synchronize_session=False` because this is a bulk delete and the caller has no
    # use for the session afterwards. The default tries to evaluate the criteria in
    # Python against whatever is already loaded, and `created_at` is stored naive on
    # SQLite while `cutoff` is timezone-aware — so purging raised TypeError whenever a
    # delivery happened to be in the session, and worked fine when none was.
    q.delete(synchronize_session=False)
    db.commit()
