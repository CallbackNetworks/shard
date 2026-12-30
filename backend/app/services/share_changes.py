"""What a share link says changed lately (ADR-0198).

A visitor asks *what became of the work*, and the activity log answers "what was written,
by whom, through which door". The public page used to be handed the log's own lines: an
event's internal name where nothing else had been written, English sentences on a Chinese
page, and the actor, which names keys and agents. This reads the same facts from where
they are kept — a status change from the log, a new task from the task, a comment from the
comment — and hands over a task, what happened to it and when. The words are the page's.
"""

from collections import Counter
from datetime import UTC, date, datetime, timedelta, tzinfo
from typing import NamedTuple

from sqlalchemy.orm import Session

from app.models import ActivityLog, Comment, Node
from app.services import graph
from app.services.bulletin import new_status
from app.services.goal_outlook import closed_at

# Weeks of news for most links, and as much again each time a reader asks for earlier. The
# share assistant reads the first of it as text too, so not a log.
MOST = 80

_STATUS_ACTIONS = ("task.status_changed", "task.done", "task.failed")
STATUSES = ("todo", "in_progress", "done", "failed")


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


class News(NamedTuple):
    at: datetime
    #: The day it was for the reader.
    day: str
    #: The status a task was given, or ``created`` / ``commented``.
    kind: str
    id: str
    title: str
    project_id: str


def _of_the_day(told: list[tuple[datetime, str]]) -> tuple[datetime, str]:
    """What a day made of a task, from what happened to it, the last first: where it was left.
    New work that has not moved is new."""
    status = next((e for e in told if e[1] in STATUSES), None)
    born = next((e for e in told if e[1] == "created"), None)
    if status and not (born and status[1] == "todo"):
        return status
    return born or told[0]


def read(db: Session, project_ids: list[str], *, comments: bool, zone: tzinfo) -> list[News]:
    """What became of the work on a link, newest first, a task once in each of the reader's
    days. Activity lists the first of it and the pictures count it, so neither can name a day
    the other does not (ADR-0199). Only work that is still on the link is named: a deleted
    task has nothing left to open, and one moved elsewhere is no longer this visitor's to
    read. ``comments`` is whether the page shows comments at all."""
    home: dict[str, str] = {}
    for pid in project_ids:
        for tid in graph.subtree_task_ids(db, pid):
            home.setdefault(tid, pid)
    if not home:
        return []

    nodes = db.query(Node.id, Node.title, Node.status, Node.created_at).filter(Node.id.in_(home)).all()
    titles = {n.id: n.title for n in nodes}
    home = {tid: pid for tid, pid in home.items() if tid in titles}
    # Written down when it was already over: it is no new work, as in the pile (ADR-0184).
    old: set[str] = set()
    for status in ("done", "failed"):
        ids = [n.id for n in nodes if n.status == status]
        old |= set(ids) - closed_at(db, ids, status).keys()

    found = [(_utc(n.created_at), "created", n.id) for n in nodes if n.created_at and n.id not in old]
    # Rows and not records: a long history is read whole, and only these columns of it.
    moves = db.query(ActivityLog.created_at, ActivityLog.action, ActivityLog.meta, ActivityLog.task_id)
    moves = moves.filter(ActivityLog.task_id.in_(home), ActivityLog.action.in_(_STATUS_ACTIONS))
    found += [(_utc(e.created_at), status, e.task_id) for e in moves if (status := new_status(e)) in STATUSES]
    if comments:
        said = db.query(Comment.created_at, Comment.task_id).filter(Comment.task_id.in_(home))
        found += [(_utc(at), "commented", tid) for at, tid in said]
    found.sort(key=lambda f: f[0], reverse=True)

    days: dict[tuple[str, str], list[tuple[datetime, str]]] = {}
    for at, kind, tid in found:
        days.setdefault((at.astimezone(zone).date().isoformat(), tid), []).append((at, kind))
    news = []
    for (day, tid), told in days.items():
        at, kind = _of_the_day(told)
        news.append(News(at, day, kind, tid, titles[tid], home[tid]))
    news.sort(key=lambda n: n.at, reverse=True)
    return news


def newest(news: list[News], back_to: date | None = None) -> dict:
    """What Activity lists: ``{"events": [...], "cut": bool, "split": bool}``. ``cut`` says
    there is more, and ``split`` that the last day listed is not all of that day.

    ``back_to`` is a day the reader asked for: the list then goes back through it and as many
    again after it, and ends where a day does."""
    end = MOST
    if back_to:
        day = back_to.isoformat()
        end += sum(n.day >= day for n in news)
        while end < len(news) and news[end].day == news[end - 1].day:
            end += 1
    cut = end < len(news)
    events = [
        {"at": n.at.isoformat(), "day": n.day, "kind": n.kind, "id": n.id, "title": n.title, "project_id": n.project_id}
        for n in news[:end]
    ]
    return {"events": events, "cut": cut, "split": cut and news[end].day == news[end - 1].day}


def per_day(news: list[News], zone: tzinfo, *, days: int) -> Counter[tuple[str, str]]:
    """How many tasks each project had news of on each of the last ``days`` days, by
    ``(project id, date)``."""
    first = (datetime.now(zone).date() - timedelta(days=days - 1)).isoformat()
    return Counter((n.project_id, n.day) for n in news if n.day >= first)
