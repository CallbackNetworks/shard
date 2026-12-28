"""What a share link says changed lately (ADR-0198).

A visitor asks *what became of the work*, and the activity log answers "what was written,
by whom, through which door". The public page used to be handed the log's own lines: an
event's internal name where nothing else had been written, English sentences on a Chinese
page, and the actor, which names keys and agents. This reads the same facts from where
they are kept — a status change from the log, a new task from the task, a comment from the
comment — and hands over a task, what happened to it and when. The words are the page's.
"""

from collections import Counter
from datetime import UTC, datetime, timedelta, tzinfo

from sqlalchemy import literal
from sqlalchemy.orm import Session

from app.models import ActivityLog, Comment, Node
from app.services import graph
from app.services.bulletin import new_status
from app.services.goal_outlook import closed_at

# Weeks of news for most links. The share assistant reads this as text too, so not a log.
MOST = 80

_STATUS_ACTIONS = ("task.status_changed", "task.done", "task.failed")
STATUSES = ("todo", "in_progress", "done", "failed")


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def read(db: Session, project_ids: list[str], *, comments: bool) -> list[dict]:
    """Everything that happened to the work on a link, newest first. ``kind`` is the status
    a task was given, or ``created`` / ``commented``. Only work that is still on the link is
    named: a deleted task has nothing left to open, and one moved elsewhere is no longer
    this visitor's to read. ``comments`` is whether the page shows comments at all."""
    home: dict[str, str] = {}
    for pid in project_ids:
        for tid in graph.subtree_task_ids(db, pid):
            home.setdefault(tid, pid)
    if not home:
        return []

    nodes = db.query(Node.id, Node.title, Node.status, Node.created_at).filter(Node.id.in_(home)).all()
    titles = {n.id: n.title for n in nodes}
    # Written down when it was already over: it is no new work, as in the pile (ADR-0184).
    old: set[str] = set()
    for status in ("done", "failed"):
        ids = [n.id for n in nodes if n.status == status]
        old |= set(ids) - closed_at(db, ids, status).keys()

    found = [(n.created_at, "created", n.id) for n in nodes if n.created_at and n.id not in old]
    moves = db.query(ActivityLog).filter(ActivityLog.task_id.in_(home), ActivityLog.action.in_(_STATUS_ACTIONS))
    found += [(e.created_at, status, e.task_id) for e in moves if (status := new_status(e)) in STATUSES]
    if comments:
        found += db.query(Comment.created_at, literal("commented"), Comment.task_id).filter(Comment.task_id.in_(home))
    found.sort(key=lambda f: _utc(f[0]), reverse=True)
    return [
        {"at": _utc(at).isoformat(), "kind": kind, "id": tid, "title": titles.get(tid), "project_id": home[tid]}
        for at, kind, tid in found
    ]


def newest(found: list[dict]) -> dict:
    """What the page's Activity lists: ``{"events": [...], "cut": bool}``."""
    return {"events": found[:MOST], "cut": len(found) > MOST}


def per_day(found: list[dict], zone: tzinfo, *, days: int) -> Counter[tuple[str, str]]:
    """How many tasks each project had news of on each of the last ``days`` days, by
    ``(project id, date)``. The same news Activity lists, counted as it lists them (ADR-0199):
    by the reader's own days, and a task once in a day whatever happened to it that day."""
    first = (datetime.now(zone).date() - timedelta(days=days - 1)).isoformat()
    seen = {
        (e["project_id"], datetime.fromisoformat(e["at"]).astimezone(zone).date().isoformat(), e["id"]) for e in found
    }
    return Counter((project, day) for project, day, _ in seen if day >= first)
