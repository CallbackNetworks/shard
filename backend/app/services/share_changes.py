"""What a share link says changed lately (ADR-0198).

A visitor asks *what became of the work*, and the activity log answers "what was written,
by whom, through which door". The public page used to be handed the log's own lines: an
event's internal name where nothing else had been written, English sentences on a Chinese
page, and the actor, which names keys and agents. This reads the same facts from where
they are kept — a status change from the log, a new task from the task, a comment from the
comment — and hands over a task, what happened to it and when. The words are the page's.
"""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import ActivityLog, Comment, Node
from app.services import graph
from app.services.bulletin import new_status

# Weeks of news for most links; the share assistant reads this as text too, so not a log.
MOST = 80

_STATUS_ACTIONS = ("task.status_changed", "task.done", "task.failed")
STATUSES = ("todo", "in_progress", "done", "failed")


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def read(db: Session, project_ids: list[str], *, decisions: dict[str, list[dict]], comments: bool) -> dict:
    """``{"events": [...], "cut": bool}``, newest first. ``kind`` is the status a task was
    given, or ``created`` / ``commented`` / ``decided``. Only work that is still on the
    link is named: a deleted task has nothing left to open, and one moved elsewhere is no
    longer this visitor's to read. ``decisions`` are the ones the page shows, by project;
    ``comments`` is whether the page shows comments at all."""
    home: dict[str, str] = {}
    for pid in project_ids:
        for tid in graph.subtree_task_ids(db, pid):
            home.setdefault(tid, pid)

    found = []
    if home:
        nodes = db.query(Node.id, Node.title, Node.created_at).filter(Node.id.in_(home)).all()
        titles = {n.id: n.title for n in nodes}
        found += [(n.created_at, "created", n.id, n.title, home[n.id]) for n in nodes if n.created_at]
        log = (
            db.query(ActivityLog)
            .filter(ActivityLog.task_id.in_(home), ActivityLog.action.in_(_STATUS_ACTIONS))
            .order_by(ActivityLog.created_at.desc())
            .limit(MOST + 1)
        )
        found += [
            (e.created_at, status, e.task_id, titles.get(e.task_id), home[e.task_id])
            for e in log
            if (status := new_status(e)) in STATUSES
        ]
        if comments:
            said = (
                db.query(Comment.created_at, Comment.task_id)
                .filter(Comment.task_id.in_(home))
                .order_by(Comment.created_at.desc())
                .limit(MOST + 1)
            )
            found += [(at, "commented", tid, titles.get(tid), home[tid]) for at, tid in said]
    found += [
        (datetime.fromisoformat(d["created_at"]), "decided", d["id"], d["name"], pid)
        for pid, held in decisions.items()
        for d in held
        if d["created_at"]
    ]
    found.sort(key=lambda f: _utc(f[0]), reverse=True)
    return {
        "events": [
            {"at": _utc(at).isoformat(), "kind": kind, "id": nid, "title": title, "project_id": pid}
            for at, kind, nid, title, pid in found[:MOST]
        ],
        "cut": len(found) > MOST,
    }
