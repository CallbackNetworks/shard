"""One unit of work is a task and everything under it (ADR-0183).

ADR-0068 settled how big a project is: top-level tasks, because a task and its subtasks
are one piece of work. How much of it was *late* or *failed* went on counting every row,
so a project of eight could be twelve late, and a parent planned in four late steps was
five of the owner's late tasks.

Here a top-level task stands for its subtasks. While it is open it is as pressing as the
most pressing thing in it, itself included: late first, then failed, then due this week,
in progress, high. So a late subtask is never lost, it is counted on its parent, and one
unit is late or failed and never both. A finished parent has nothing left to press, and a
failed one is failed. A subtask whose parent is not among the tasks asked about stands for
itself, or narrowing a list would hide work (ADR-0094).

Counts read this. Listings keep their own policy and show the rows their reader acts on.
The client has the same rule in ``frontend/src/utils/workUnits.js``; mirrored case tables
hold the two together (``tests/test_work_units.py``, ``utils/__tests__/workUnits.test.js``).
"""

from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.services import graph

DUE_SOON_DAYS = 7
REASONS = ("overdue", "failed", "due_soon", "in_progress", "high")


def naive(value: datetime | None) -> datetime | None:
    return value.replace(tzinfo=None) if value is not None else None


def is_due_within(task, days: int, now: datetime) -> bool:
    due = naive(getattr(task, "due_date", None))
    if due is None or graph.is_closed(task.status):
        return False
    now = naive(now)
    return now <= due <= now + timedelta(days=days)


def reason(task, now: datetime) -> str | None:
    """The one reason a single row needs somebody, or None (``nextUpReason``)."""
    if task.status == "done":
        return None
    if graph.is_overdue(task, now):
        return "overdue"
    if task.status == "failed":
        return "failed"
    if is_due_within(task, DUE_SOON_DAYS, now):
        return "due_soon"
    if task.status == "in_progress":
        return "in_progress"
    if task.priority == "high":
        return "high"
    return None


@dataclass
class Unit:
    """A top-level task and how its whole family stands. ``reason_date`` is the date
    ``reason`` is read off: the task's own, or a subtask's when only that one is late."""

    task: object
    reason: str | None
    reason_date: datetime | None
    due_soon: bool
    in_progress: bool
    subtasks: dict

    @property
    def late(self) -> bool:
        return self.reason == "overdue"

    @property
    def failed(self) -> bool:
        return self.reason == "failed"


def _unit(task, subs: list, now: datetime) -> Unit:
    open_ = not graph.is_closed(task.status)
    # A closed task answers for itself alone: nothing under finished work is pressing.
    family = [task, *subs] if open_ else [task]
    why = min((r for r in (reason(t, now) for t in family) if r), key=REASONS.index, default=None)
    when = None
    if why in ("overdue", "due_soon"):
        dated = [t for t in family if reason(t, now) == why]
        # Its own date when it has one that says so, or the earliest among its subtasks.
        when = task.due_date if task in dated else min((t.due_date for t in dated), key=naive)
    return Unit(
        task=task,
        reason=why,
        reason_date=when,
        due_soon=why != "overdue" and any(is_due_within(t, DUE_SOON_DAYS, now) for t in family),
        in_progress=open_ and any(t.status == "in_progress" for t in family),
        subtasks={
            "total": len(subs),
            "open": sum(1 for t in subs if not graph.is_closed(t.status)),
            "late": sum(1 for t in subs if open_ and graph.is_overdue(t, now)),
            "failed": sum(1 for t in subs if t.status == "failed"),
        },
    )


def fold(tasks: list, parents: dict[str, str], now: datetime) -> list[Unit]:
    """``tasks`` as units, in the order their top-level tasks came. ``parents`` maps a
    subtask's id to its parent's. Pure, so the case table needs no database."""
    here = {t.id for t in tasks}

    def root_of(task_id: str) -> str:
        seen = {task_id}
        while (up := parents.get(task_id)) in here and up not in seen:
            seen.add(up)
            task_id = up
        return task_id

    subs = defaultdict(list)
    tops = []
    for t in tasks:
        root = root_of(t.id)
        if root == t.id:
            tops.append(t)
        else:
            subs[root].append(t)
    return [_unit(t, subs[t.id], now) for t in tops]


def read(db: Session, tasks: list, now: datetime | None = None) -> list[Unit]:
    """:func:`fold` for loaded task views, with their parents looked up in one query."""
    return fold(tasks, graph.parent_task_map(db, [t.id for t in tasks]), now or datetime.now(UTC))


def tally(db: Session, tasks: list, now: datetime | None = None) -> dict[str, int]:
    """How many units of these tasks are late, and how many failed."""
    units = read(db, tasks, now)
    return {"late": sum(u.late for u in units), "failed": sum(u.failed for u in units)}
