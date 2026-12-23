"""What happened since the owner was last here, and what of it needs them (ADR-0179).

The activity log answers "what was written, in what order". The question somebody opens
the page with is another one: *what changed while I was away, who did it, and does any of
it need me?* This module answers that once, for the Activity page and for an agent
(``GET /api/activity/bulletin``, ``GET /api/v1/bulletin``).

**Away.** Nothing records a visit, so absence is read off the log itself: the owner's own
writes, and the first silence of ``AWAY`` or longer going back from now. The write before
that silence is when they left. Reading the page writes nothing, so opening it does not
make the bulletin forget the night — and neither does working for an hour after reading
it, because the long silence is still the first one going back.

**Hands.** ``ActivityLog.actor`` is free text with a handful of conventions. A name without
a colon that is not one of the machine names is a person, and this is a one-person tool.

**Stories.** One per task or container, not one per event, and judged by how things stand
*now*: a build that failed at three and was fixed at four is finished work, not a problem.
The words are the client's (both languages); this returns the facts they are made from.
"""

from collections import defaultdict
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.models import ActivityLog, Node
from app.services import graph

AWAY = timedelta(hours=4)
LOOK_BACK = timedelta(days=14)
# With no silence to go by (a first visit, or somebody who has been writing all along).
DEFAULT_WINDOW = timedelta(hours=24)
MAX_EVENTS = 1000
DAYS = 56

_AUTOMATION = {"workflow", "scheduler", "system", "api"}
_SYNC_PREFIXES = ("issue-sync:", "pr-sync:")
# True and not news: the plumbing of the log rather than anything about the work.
_QUIET = {"share.viewed", "rule.skipped", "node.updated", "subscription.created"}
_QUIET_PREFIXES = ("api_key.", "task.webhook_secret")

GROUPS = ("needs_you", "finished", "open", "changed")


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def hand(actor: str | None) -> tuple[str, str]:
    """``(kind, name)`` of whoever signed an event; kind is one of
    ``you`` / ``agent`` / ``ci`` / ``automation`` / ``visitor``."""
    if not actor or actor in ("user", "bulk", "import"):
        return "you", ""
    if actor == "assistant":
        return "agent", "Assistant"
    if actor.startswith(("api:", "api_key:")):
        # `api:<key>` or `api:<key>:<X-Agent-Id>`; the agent's own name is the better one.
        parts = [p for p in actor.split(":")[1:] if p]
        return "agent", (parts[-1] if parts else "API")
    if actor == "webhook":
        return "ci", "CI"
    if actor in _AUTOMATION:
        return "automation", ""
    if actor.startswith(_SYNC_PREFIXES):
        return "automation", actor.split(":", 1)[1]
    if actor.startswith("visitor:"):
        return "visitor", ""
    return "you", actor


def _subject(entry: ActivityLog) -> str | None:
    return entry.task_id or (entry.meta or {}).get("node_id") or entry.project_id


def _is_news(entry: ActivityLog) -> bool:
    if entry.action in _QUIET or entry.action.startswith(_QUIET_PREFIXES):
        return False
    # A rule that ran and changed nothing (ADR-0053).
    return not (entry.action == "rule.executed" and (entry.meta or {}).get("effect_count") == 0)


def _new_status(entry: ActivityLog) -> str | None:
    if entry.action == "task.status_changed":
        return (entry.meta or {}).get("new_status")
    return {"task.done": "done", "task.failed": "failed"}.get(entry.action)


def left_at(db: Session, now: datetime) -> datetime | None:
    """When the owner last wrote something before their latest long absence."""
    rows = (
        db.query(ActivityLog.created_at, ActivityLog.actor)
        .filter(ActivityLog.created_at >= now - LOOK_BACK)
        .order_by(ActivityLog.created_at.desc())
        .limit(20000)
    )
    later = now
    for created_at, actor in rows:
        if hand(actor)[0] != "you":
            continue
        at = _utc(created_at)
        if later - at >= AWAY:
            return at
        later = at
    return None


def _state_story(node: Node, events: list[ActivityLog], *, is_task: bool) -> tuple[str, str]:
    """``(group, kind)`` for a subject, from how it stands now and what happened to it."""
    actions = {e.action for e in events}
    if not is_task:
        builds = [e for e in events if e.action == "webhook.container_event" and (e.meta or {}).get("status")]
        if builds:
            return (
                ("needs_you", "build_failed") if builds[-1].meta["status"] == "failed" else ("changed", "build_passed")
            )
        return "changed", "created" if actions & {"node.created", "project.created"} else "updated"

    outcomes = [_new_status(e) for e in events if _new_status(e)]
    if node.status == "failed" and "failed" in outcomes:
        return "needs_you", "failed"
    if node.status == "done" and "done" in outcomes:
        return "finished", "done"
    if "webhook.unmapped_status" in actions:
        return "needs_you", "unread_build"
    worked = any(hand(e.actor)[0] == "agent" for e in events)
    if node.status == "in_progress" and worked:
        return "open", "working"
    if "comment.created" in actions or "task.commented" in actions:
        return "changed", "comments"
    if "task.created" in actions or "task.recurred" in actions:
        return "changed", "created"
    if "task.sla_escalated" in actions:
        return "changed", "stuck"
    if "task.progress_updated" in actions:
        return "changed", "progress"
    return "changed", "updated"


def _event_out(entry: ActivityLog, subject: str | None, titles: dict) -> dict:
    kind, name = hand(entry.actor)
    return {
        "id": entry.id,
        "at": _utc(entry.created_at),
        "hand": kind,
        "name": name,
        "action": entry.action,
        "detail": entry.detail,
        "status": _new_status(entry),
        "subject_id": subject,
        "title": titles.get(subject),
        "project_id": entry.project_id,
        "actions": (entry.meta or {}).get("actions"),
    }


def _work(events: list[ActivityLog], nodes: dict, now: datetime) -> list[dict]:
    """How long each agent had each task open: from its first word on it to finishing it,
    or to now while the task is still in progress, or to its last word."""
    spans = {}
    for e in events:
        kind, name = hand(e.actor)
        if kind != "agent" or not e.task_id:
            continue
        key = (name, e.task_id)
        at = _utc(e.created_at)
        span = spans.setdefault(key, {"name": name, "subject_id": e.task_id, "start": at, "end": at, "open": False})
        if not span.get("closed"):
            span["end"] = at
        if _new_status(e) in ("done", "failed"):
            span["closed"] = True
    for (_, task_id), span in spans.items():
        node = nodes.get(task_id)
        if not span.pop("closed", False) and node is not None and node.status == "in_progress":
            span["end"], span["open"] = now, True
    return sorted(spans.values(), key=lambda s: s["start"])


def finished_by_day(db: Session, *, now: datetime, tz_offset: int, scope: set[str] | None) -> dict:
    """Tasks finished per day over eight weeks, by whose hand. A task finished twice in a
    day (reopened, closed again) is one, under whoever closed it last."""
    shift = timedelta(minutes=tz_offset)
    today = (now + shift).date()
    first = today - timedelta(days=DAYS - 1)
    since = datetime(first.year, first.month, first.day, tzinfo=UTC) - shift
    query = (
        db.query(ActivityLog)
        .filter(ActivityLog.created_at >= since, ActivityLog.action.in_(("task.status_changed", "task.done")))
        .order_by(ActivityLog.created_at)
    )
    last: dict[tuple, tuple] = {}
    for e in query:
        if _new_status(e) != "done" or not e.task_id or (scope is not None and e.task_id not in scope):
            continue
        last[((_utc(e.created_at) + shift).date(), e.task_id)] = hand(e.actor)
    days = [{"date": first + timedelta(days=i), "you": 0, "agents": 0, "others": 0} for i in range(DAYS)]
    names: dict[str, int] = defaultdict(int)
    for (day, _), (kind, name) in last.items():
        i = (day - first).days
        if not 0 <= i < DAYS:
            continue
        days[i]["you" if kind == "you" else "agents" if kind == "agent" else "others"] += 1
        if kind == "agent" and i >= DAYS // 2:
            names[name] += 1
    return {"days": days, "agents": [{"name": n, "done": c} for n, c in sorted(names.items(), key=lambda x: -x[1])]}


def compute(
    db: Session,
    *,
    now: datetime | None = None,
    since: datetime | None = None,
    tz_offset: int = 0,
    projects: list | None = None,
) -> dict:
    """The bulletin. ``projects`` narrows it to a scoped key's own containers."""
    now = _utc(now or datetime.now(UTC))
    left = _utc(since) if since else left_at(db, now)
    start = left or now - DEFAULT_WINDOW

    scope = None
    if projects is not None:
        scope = {p.id for p in projects}
        for p in projects:
            scope.update(graph.subtree_task_ids(db, p.id))

    rows = (
        db.query(ActivityLog)
        .filter(ActivityLog.created_at > start, ActivityLog.created_at <= now)
        .order_by(ActivityLog.created_at.desc(), ActivityLog.id)
        .limit(MAX_EVENTS + 1)
        .all()
    )
    truncated = len(rows) > MAX_EVENTS
    news = [e for e in reversed(rows[:MAX_EVENTS]) if _is_news(e) and hand(e.actor)[0] != "you"]
    if scope is not None:
        news = [e for e in news if _subject(e) in scope]

    by_subject: dict[str, list[ActivityLog]] = defaultdict(list)
    for e in news:
        if (subject := _subject(e)) is not None:
            by_subject[subject].append(e)

    # What went late in the meantime needs nobody to have written anything.
    late = {}
    for t in graph.task_views_for_ids(db, _due_between(db, start, now)):
        if (scope is None or t.id in scope) and graph.is_overdue(t, now):
            late[t.id] = t

    ids = set(by_subject) | set(late)
    nodes = {n.id: n for n in db.query(Node).filter(Node.id.in_(ids)).all()} if ids else {}
    titles = {i: n.title for i, n in nodes.items()}
    task_types = graph.task_type_keys(db)

    stories = []
    for subject, node in nodes.items():
        events = by_subject.get(subject, [])
        is_task = node.type in task_types
        if subject in late and node.status != "failed":
            group, kind = "needs_you", "late"
        else:
            group, kind = _state_story(node, events, is_task=is_task)
        closing = next((e for e in reversed(events) if _new_status(e) in ("done", "failed")), None)
        told = closing if kind in ("done", "failed") else events[-1] if events else None
        at = _utc(late[subject].due_date) if kind == "late" else _utc(told.created_at)
        who, name = hand(told.actor) if told is not None else ("automation", "")
        project_id = next((e.project_id for e in events if e.project_id), None)
        stories.append(
            {
                "id": subject,
                "type": node.type,
                "title": node.title,
                "group": group,
                "kind": kind,
                "at": at,
                "hand": who,
                "name": name,
                "project_id": project_id if is_task else subject,
                "failures": sum(1 for e in events if _new_status(e) == "failed"),
                "comments": sum(1 for e in events if e.action in ("comment.created", "task.commented")),
                "events": len(events),
            }
        )
    _name_projects(db, stories)
    stories.sort(key=lambda s: s["at"], reverse=True)
    stories.sort(key=lambda s: GROUPS.index(s["group"]))

    return {
        "since": start,
        "left": left is not None,
        "generated_at": now,
        "truncated": truncated,
        "stories": stories,
        "events": [_event_out(e, _subject(e), titles) for e in reversed(news)],
        "work": _work(news, nodes, now),
        "finished": finished_by_day(db, now=now, tz_offset=tz_offset, scope=scope),
    }


def _due_between(db: Session, start: datetime, end: datetime) -> list[str]:
    rows = db.query(Node.id).filter(
        graph.task_type_filter(db), Node.due_date.isnot(None), Node.due_date > start, Node.due_date <= end
    )
    return [r[0] for r in rows]


def _name_projects(db: Session, stories: list[dict]) -> None:
    for s in stories:
        if s["project_id"] is None:
            s["project_id"] = graph.project_id_of_task(db, s["id"])
    ids = {s["project_id"] for s in stories if s["project_id"]}
    names = dict(db.query(Node.id, Node.title).filter(Node.id.in_(ids)).all()) if ids else {}
    for s in stories:
        s["project_name"] = names.get(s["project_id"])
        if s["project_name"] is None:
            s["project_id"] = None
