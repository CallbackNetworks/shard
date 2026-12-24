"""What to do next, for whoever asks: the Overview's rule, served (ADR-0175).

ADR-0173 gave the Overview one ranking — each piece of open work gets at most one reason,
overdue → failed → due this week → in progress → high, first match wins — and ADR-0174 a
per-reason quota so failed work is not buried under old overdue work. Both lived only in
``frontend/src/utils/commandCenter.js``. An agent asking the same question got
``/api/v1/summary``, 62KB with no failed tasks in it, a different overdue count (top-level
tasks of every project, archived included) and no due-this-week or done-today at all.

This is the same rule on the server, over the same set the Overview counts: the tasks
of each *active* project, whatever container below it they sit in, each counted once, folded into units of work so that a
subtask counts on its parent (ADR-0183, ``services/work_units.py``). The client copy stays
— the Overview's slices filter what it already has loaded, and a round trip per click would
cost what ADR-0173 saved — so the two are pinned by mirrored case tables, and changing a
rule means changing both.

"Done today" is the UTC date of ``updated_at``. The Overview uses the browser's local
date; no task has a completion timestamp to do better with.
"""

from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.services import graph, work_units
from app.services.work_units import REASONS, naive

QUOTA = {"overdue": 3, "failed": 2, "due_soon": 2, "in_progress": 1, "high": 1}
DEFAULT_LIMIT = 7
_PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}


def is_done_today(task, now: datetime) -> bool:
    updated = naive(getattr(task, "updated_at", None))
    return task.status == "done" and updated is not None and updated.date() == naive(now).date()


def _sort_key(item: dict) -> tuple:
    rank = REASONS.index(item["reason"])
    priority = _PRIORITY_RANK.get(item["priority"], 1)
    due = naive(item["reason_date"] or item["due_date"])
    if item["reason"] == "overdue":
        # Most recently late first (ADR-0174): oldest-first put 200-day-old work on top.
        return (rank, priority, -(due.timestamp() if due else 0), "")
    return (rank, priority, due.timestamp() if due else float("inf"), item["title"] or "")


def pick(ranked: list[dict], size: int) -> list[dict]:
    """Quota per reason first, unused slots back in rank order (``pickNextUp``)."""
    picked: set[int] = set()
    taken = dict.fromkeys(REASONS, 0)
    for i, item in enumerate(ranked):
        if len(picked) >= size:
            break
        if taken[item["reason"]] < QUOTA[item["reason"]]:
            picked.add(i)
            taken[item["reason"]] += 1
    for i in range(len(ranked)):
        if len(picked) >= size:
            break
        picked.add(i)
    return [item for i, item in enumerate(ranked) if i in picked]


def compute(db: Session, projects: list, *, now: datetime | None = None, limit: int | None = DEFAULT_LIMIT) -> dict:
    """Counts and the ranked list over the work of ``projects``, the same work their sizes
    count (ADR-0065). A task two of them reach is filed under the one that holds it.

    ``limit=None`` returns every task that has a reason, in rank order, without quotas —
    the Overview's "see all" list.
    """
    now = now or datetime.now(UTC)
    seen: set[str] = set()
    rows: list[tuple] = []
    for reach in (graph.contained_task_ids, graph.subtree_task_ids):
        for project in projects:
            ids = [tid for tid in reach(db, project.id) if tid not in seen]
            seen.update(ids)
            rows.extend((task, project) for task in graph.task_views_for_ids(db, ids))

    held_by = {task.id: project for task, project in rows}
    units = work_units.read(db, [task for task, _ in rows], now)
    metrics = {
        "open": sum(1 for u in units if not graph.is_closed(u.task.status)),
        "overdue": sum(u.late for u in units),
        "failed": sum(u.failed for u in units),
        "due_soon": sum(u.due_soon for u in units),
        "in_progress": sum(u.in_progress for u in units),
        "done_today": sum(1 for u in units if is_done_today(u.task, now)),
    }

    ranked = [
        {
            "reason": u.reason,
            "id": u.task.id,
            "title": u.task.title,
            "status": u.task.status,
            "priority": u.task.priority,
            "due_date": u.task.due_date,
            "reason_date": u.reason_date,
            "subtasks": u.subtasks,
            "project_id": held_by[u.task.id].id,
            "project_name": held_by[u.task.id].name,
        }
        for u in units
        if u.reason
    ]
    ranked.sort(key=_sort_key)
    by_reason = dict.fromkeys(REASONS, 0)
    for item in ranked:
        by_reason[item["reason"]] += 1

    items = ranked if limit is None else pick(ranked, limit)
    return {
        "metrics": metrics,
        "by_reason": by_reason,
        "ranked_total": len(ranked),
        "items": items,
        "generated_at": now,
    }
