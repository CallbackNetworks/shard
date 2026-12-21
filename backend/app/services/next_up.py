"""What to do next, for whoever asks: the Overview's rule, served (ADR-0175).

ADR-0173 gave the Overview one ranking — each open task gets at most one reason,
overdue → failed → due this week → in progress → high, first match wins — and
ADR-0174 a per-reason quota so failed work is not buried under old overdue work. Both
lived only in ``frontend/src/utils/commandCenter.js``. An agent asking the same
question got ``/api/v1/summary``, 62KB with no failed tasks in it, a different overdue
count (top-level tasks of every project, archived included) and no due-this-week or
done-today at all.

This is the same rule on the server, over the same set the Overview counts: the tasks
directly in each *active* project, each counted once. The client copy stays — the
Overview's slices filter what it already has loaded, and a round trip per click would
cost what ADR-0173 saved — so the two are pinned by mirrored case tables:
``tests/test_next_up.py`` and ``frontend/src/utils/__tests__/commandCenter.test.js``
carry the same cases, and changing a rule means changing both.

"Done today" is the UTC date of ``updated_at``. The Overview uses the browser's local
date; no task has a completion timestamp to do better with.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.services import graph

DUE_SOON_DAYS = 7
REASONS = ("overdue", "failed", "due_soon", "in_progress", "high")
QUOTA = {"overdue": 3, "failed": 2, "due_soon": 2, "in_progress": 1, "high": 1}
DEFAULT_LIMIT = 7
_PRIORITY_RANK = {"high": 0, "medium": 1, "low": 2}


def _naive(value: datetime | None) -> datetime | None:
    return value.replace(tzinfo=None) if value is not None else None


def is_due_within(task, days: int, now: datetime) -> bool:
    due = _naive(getattr(task, "due_date", None))
    if due is None or graph.is_closed(task.status):
        return False
    now = _naive(now)
    return now <= due <= now + timedelta(days=days)


def is_done_today(task, now: datetime) -> bool:
    updated = _naive(getattr(task, "updated_at", None))
    return task.status == "done" and updated is not None and updated.date() == _naive(now).date()


def reason(task, now: datetime) -> str | None:
    """The one reason an open task is on the list, or None (``nextUpReason``)."""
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


def _sort_key(item: dict) -> tuple:
    rank = REASONS.index(item["reason"])
    priority = _PRIORITY_RANK.get(item["priority"], 1)
    due = item["_due"]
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
    """Counts and the ranked list over ``projects``' directly contained tasks.

    ``limit=None`` returns every task that has a reason, in rank order, without quotas —
    the Overview's "see all" list.
    """
    now = now or datetime.now(UTC)
    seen: set[str] = set()
    rows: list[tuple] = []
    for project in projects:
        for task in graph.task_views_for_ids(db, graph.contained_task_ids(db, project.id)):
            if task.id in seen:
                continue
            seen.add(task.id)
            rows.append((task, project))

    tasks = [t for t, _ in rows]
    metrics = {
        "open": sum(1 for t in tasks if not graph.is_closed(t.status)),
        "overdue": sum(1 for t in tasks if graph.is_overdue(t, now)),
        "failed": sum(1 for t in tasks if t.status == "failed"),
        "due_soon": sum(1 for t in tasks if is_due_within(t, DUE_SOON_DAYS, now)),
        "in_progress": sum(1 for t in tasks if t.status == "in_progress"),
        "done_today": sum(1 for t in tasks if is_done_today(t, now)),
    }

    ranked = []
    for task, project in rows:
        why = reason(task, now)
        if why is None:
            continue
        ranked.append(
            {
                "reason": why,
                "id": task.id,
                "title": task.title,
                "status": task.status,
                "priority": task.priority,
                "due_date": task.due_date,
                "project_id": project.id,
                "project_name": project.name,
                "_due": _naive(task.due_date),
            }
        )
    ranked.sort(key=_sort_key)
    by_reason = dict.fromkeys(REASONS, 0)
    for item in ranked:
        by_reason[item["reason"]] += 1

    items = ranked if limit is None else pick(ranked, limit)
    for item in items:
        item.pop("_due", None)
    return {
        "metrics": metrics,
        "by_reason": by_reason,
        "ranked_total": len(ranked),
        "items": items,
        "generated_at": now,
    }
