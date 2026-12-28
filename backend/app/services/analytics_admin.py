"""The planning analytics, for both doors (ADR-0086).

``/api/v1`` had overview, heatmap, velocity and status-trend — the retrospective half. The
half that answers *what should I do next* (critical path, burn-down, calibrated estimates)
was internal-only, which is the half an agent planning work actually needs.

Moved here rather than re-derived on the v1 side. The retrospective half (heatmap, status
trend, velocity) used to be written out once per router; the public share page needed it
too, and a third copy is a third answer to a question that has one.
"""

from collections import Counter
from datetime import UTC, datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import ActivityLog, Node
from app.services import graph, work_units
from app.services.critical_path import compute_critical_path
from app.services.datetimes import ensure_aware
from app.services.goal_outlook import finished_at

# Estimate size buckets, in minutes: (label, low, high-inclusive or None for open-ended).
ESTIMATE_BUCKETS = [
    ("<=30m", 0, 30),
    ("31-60m", 31, 60),
    ("1-2h", 61, 120),
    ("2-4h", 121, 240),
    (">4h", 241, None),
]

# Minimum completed samples before a calibration suggestion is offered at all, and the
# minimum in a specific size bucket before we trust that bucket's ratio over the overall
# median.
MIN_CALIBRATION_SAMPLE = 5
MIN_BUCKET_SAMPLE = 3


def heatmap(
    db: Session,
    *,
    start: datetime | None = None,
    end: datetime | None = None,
    project_ids: list[str] | None = None,
    exclude_actions: tuple[str, ...] = (),
) -> list[dict]:
    """Activity rows per day, default the last year. ``project_ids=None`` is unscoped."""
    end = end or datetime.now(UTC)
    start = start or end - timedelta(days=365)
    day_col = func.date(ActivityLog.created_at).label("day")
    q = db.query(day_col, func.count(ActivityLog.id).label("count")).filter(
        ActivityLog.created_at >= start,
        ActivityLog.created_at <= end,
    )
    if project_ids is not None:
        q = q.filter(ActivityLog.project_id.in_(project_ids))
    if exclude_actions:
        q = q.filter(ActivityLog.action.notin_(exclude_actions))
    rows = q.group_by(day_col).order_by(day_col).all()
    return [{"date": str(r.day), "count": r.count} for r in rows]


def heatmap_by_project(
    db: Session, project_ids: list[str], *, days: int = 182, exclude_actions: tuple[str, ...] = ()
) -> dict[str, list[dict]]:
    """``heatmap`` split by project: one daily series per project id, quiet projects
    included as empty lists so the caller can draw a flat line rather than nothing."""
    start = datetime.now(UTC) - timedelta(days=days)
    day_col = func.date(ActivityLog.created_at).label("day")
    q = db.query(ActivityLog.project_id, day_col, func.count(ActivityLog.id).label("count")).filter(
        ActivityLog.created_at >= start,
        ActivityLog.project_id.in_(project_ids),
    )
    if exclude_actions:
        q = q.filter(ActivityLog.action.notin_(exclude_actions))
    out: dict[str, list[dict]] = {pid: [] for pid in project_ids}
    for pid, day, count in q.group_by(ActivityLog.project_id, day_col).order_by(day_col).all():
        out[pid].append({"date": str(day), "count": count})
    return out


#: The states the trend splits a day into, as ``TaskView`` reads them.
TREND_STATUSES = ("todo", "in_progress", "done", "failed")


def status_trend(
    db: Session, *, days: int = 30, project_ids: list[str] | None = None, now: datetime | None = None
) -> list[dict]:
    """Per day, how many tasks existed by its end, split by the status each had *then*.

    Read backwards: every task starts from its status now and the log's changes are undone,
    newest first, so the last day always agrees with the numbers beside it. A task the log
    never saw change has had one status since it was written down. This used to count every
    past day with today's status, which drew finished work as finished before it was.

    A size, so it follows the one size rule (ADR-0068): top-level tasks only, a project's
    over its whole subtree. A deleted task is in no day, because nothing says where it was.
    """
    now = now or datetime.now(UTC)
    ends = [
        (now - timedelta(days=i)).replace(hour=23, minute=59, second=59, microsecond=999999)
        for i in range(days - 1, -1, -1)
    ]
    tasks = db.query(Node.id, Node.status, Node.created_at).filter(graph.task_type_filter(db))
    if project_ids is None:
        tasks = tasks.filter(graph.top_level_task_filter(db))
    else:
        within = {tid for pid in project_ids for tid in graph.subtree_task_ids(db, pid, top_level_only=True)}
        tasks = tasks.filter(Node.id.in_(within))
    rows = tasks.all()
    born = {tid: ensure_aware(created) for tid, _, created in rows}
    # An empty status reads as "todo" everywhere else (TaskView), so it does here.
    status = {tid: state or "todo" for tid, state, _ in rows}

    changes = [
        (ensure_aware(at), tid, (meta or {}).get("old_status") or "todo")
        for tid, meta, at in db.query(ActivityLog.task_id, ActivityLog.meta, ActivityLog.created_at)
        .filter(ActivityLog.action == "task.status_changed", ActivityLog.created_at > ends[0])
        .order_by(ActivityLog.created_at)
        if tid in status
    ]

    result = []
    for end in reversed(ends):
        while changes and changes[-1][0] > end:
            _, tid, before = changes.pop()
            status[tid] = before
        counts = Counter(state for tid, state in status.items() if born[tid] <= end)
        result.append({"date": end.strftime("%Y-%m-%d"), **{s: counts[s] for s in TREND_STATUSES}})
    return result[::-1]


def velocity(db: Session, project_id: str) -> list[dict]:
    """Completed tasks per completed cycle, oldest first."""
    cycles = [c for c in graph.cycles_in_project(db, project_id) if c.status == "completed"]
    cycles.sort(key=lambda c: (c.start_date is None, c.start_date))
    result = []
    for cycle in cycles:
        c_tasks = graph.tasks_in_cycle(db, cycle.id)
        result.append(
            {
                "cycle_id": cycle.id,
                "name": cycle.name,
                "total_tasks": len(c_tasks),
                "completed_tasks": sum(1 for t in c_tasks if t.status == "done"),
                "start_date": cycle.start_date.isoformat() if cycle.start_date else None,
                "end_date": cycle.end_date.isoformat() if cycle.end_date else None,
            }
        )
    return result


def critical_path(db: Session, project_id: str):
    """The longest dependency chain through a project — what actually gates the end date."""
    return compute_critical_path(db, project_id)


def burndown(db: Session, cycle_id: str) -> list[dict]:
    cycle = graph.get_cycle(db, cycle_id)
    if not cycle:
        return []

    start = ensure_aware(cycle.start_date) or ensure_aware(cycle.created_at)
    end = ensure_aware(cycle.end_date) or datetime.now(UTC)
    if not start:
        return []

    task_ids = graph.task_ids_in_cycle(db, cycle_id)
    if not task_ids:
        return []

    total = len(task_ids)
    dates = _done_dates(db, db.query(Node).filter(graph.task_type_filter(db), Node.id.in_(task_ids)).all())
    result = []
    current = start
    while current <= end:
        day_end = current.replace(hour=23, minute=59, second=59)
        done_count = sum(1 for d in dates if d <= day_end)
        result.append({"date": current.strftime("%Y-%m-%d"), "remaining": total - done_count, "done": done_count})
        current += timedelta(days=1)
        if len(result) > 365:
            break

    return result


def cycle_facts(db: Session, cycle_id: str) -> dict | None:
    """What a sprint took on, and when each task of it that is done was finished. No days
    and no last day: whoever draws it knows which day it is where they are, and work
    finished after the sprint's end was finished all the same."""
    cycle = graph.get_cycle(db, cycle_id)
    task_ids = graph.task_ids_in_cycle(db, cycle_id) if cycle else []
    if not task_ids:
        return None
    tasks = db.query(Node).filter(graph.task_type_filter(db), Node.id.in_(task_ids)).all()
    start, end = ensure_aware(cycle.start_date), ensure_aware(cycle.end_date)
    return {
        # A date where one was set, or else the moment the sprint was made.
        "start": start.astimezone(UTC).date().isoformat() if start else ensure_aware(cycle.created_at).isoformat(),
        "end": end.astimezone(UTC).date().isoformat() if end else None,
        "total": len(tasks),
        "done": [d.isoformat() for d in sorted(_done_dates(db, tasks))],
    }


def _done_dates(db: Session, tasks: list[Node]) -> list[datetime]:
    """When each task that is done now was marked done.

    Read from the activity log, not ``updated_at``: editing a finished task moves
    ``updated_at`` and would move the day it was finished with it. A task the log never
    saw being finished (imported, or older than the log) falls back to ``updated_at``.
    """
    done = [t for t in tasks if t.status == "done"]
    logged = finished_at(db, [t.id for t in done])
    dates = (ensure_aware(logged.get(t.id) or t.updated_at) for t in done)
    return [d for d in dates if d]


def cycle_burndown(db: Session, cycle_id: str) -> list[dict]:
    """Daily remaining tasks for a cycle, with the ideal line alongside."""
    cycle = graph.get_cycle(db, cycle_id)
    if not cycle:
        return []

    cycle_task_ids = graph.task_ids_in_cycle(db, cycle.id)
    if not cycle_task_ids:
        return []

    tasks = db.query(Node).filter(graph.task_type_filter(db), Node.id.in_(cycle_task_ids)).all()
    total = len(tasks)

    # SQLite hands these back naive for the same column PostgreSQL makes aware, and both
    # are compared against `now` below — so a cycle *with* an end date raised TypeError
    # and a cycle without one worked. See services/datetimes.
    start = ensure_aware(cycle.start_date) or min(
        (ensure_aware(t.created_at) for t in tasks), default=datetime.now(UTC)
    )
    end = ensure_aware(cycle.end_date) or datetime.now(UTC)

    dates = _done_dates(db, tasks)
    result = []
    current = start.replace(hour=0, minute=0, second=0, microsecond=0)
    end_day = end.replace(hour=23, minute=59, second=59)
    today = datetime.now(UTC)
    if end_day > today:
        end_day = today

    while current <= end_day:
        day_end = current.replace(hour=23, minute=59, second=59)
        done_by_day = sum(1 for d in dates if d <= day_end)
        result.append(
            {
                "date": current.strftime("%Y-%m-%d"),
                "remaining": total - done_by_day,
                "total": total,
                "done": done_by_day,
            }
        )
        current += timedelta(days=1)

    if len(result) > 1:
        for i, point in enumerate(result):
            point["ideal"] = round(total - (total * i / (len(result) - 1)), 1)

    return result


def _completed_estimated(db: Session, project_id: str | None, cap: int) -> list:
    """Done tasks that carry both an estimate and a spend, newest first.

    ``time_estimate``/``time_spent`` live in ``node.data`` (JSON), so they are filtered in
    Python after the hot-column query for dialect-safety (ADR-0033).
    """
    q = db.query(Node).filter(graph.task_type_filter(db), Node.status == "done")
    if project_id:
        q = q.filter(Node.id.in_(graph.contained_task_ids(db, project_id)))
    return [
        v
        for v in (graph.task_view(n, db) for n in q.order_by(Node.updated_at.desc()).all())
        if v.time_estimate and v.time_estimate > 0 and v.time_spent and v.time_spent > 0
    ][:cap]


def _median(values: list[float]) -> float:
    n = len(values)
    return values[n // 2] if n % 2 == 1 else (values[n // 2 - 1] + values[n // 2]) / 2


def estimation_calibration(db: Session, project_id: str | None = None, limit: int = 500) -> dict:
    """Compare ``time_estimate`` against ``time_spent`` on completed tasks.

    Returns overall calibration (spent/estimate ratio) plus accuracy grouped by estimate
    size, so systematic under/over-estimation becomes visible.
    """
    tasks = _completed_estimated(db, project_id, limit)

    if not tasks:
        return {
            "sample_size": 0,
            "overall_ratio": None,
            "median_ratio": None,
            "within_20_pct": None,
            "underestimated": 0,
            "overestimated": 0,
            "buckets": [],
            "recent_tasks": [],
        }

    ratios = sorted(t.time_spent / t.time_estimate for t in tasks)
    n = len(ratios)
    total_estimate = sum(t.time_estimate for t in tasks)
    total_spent = sum(t.time_spent for t in tasks)
    within = sum(1 for r in ratios if 0.8 <= r <= 1.2)

    buckets = []
    for label, low, high in ESTIMATE_BUCKETS:
        bucket_tasks = [t for t in tasks if t.time_estimate >= low and (high is None or t.time_estimate <= high)]
        if not bucket_tasks:
            buckets.append({"label": label, "count": 0, "avg_ratio": None})
            continue
        bucket_ratio = sum(t.time_spent for t in bucket_tasks) / sum(t.time_estimate for t in bucket_tasks)
        buckets.append({"label": label, "count": len(bucket_tasks), "avg_ratio": round(bucket_ratio, 2)})

    recent_projects = graph.project_ids_map(db, [t.id for t in tasks[:20]])
    recent = [
        {
            "id": t.id,
            "title": t.title,
            "project_id": next(iter(recent_projects.get(t.id, [])), None),
            "time_estimate": t.time_estimate,
            "time_spent": t.time_spent,
            "ratio": round(t.time_spent / t.time_estimate, 2),
        }
        for t in tasks[:20]
    ]

    return {
        "sample_size": n,
        "overall_ratio": round(total_spent / total_estimate, 2),
        "median_ratio": round(_median(ratios), 2),
        "within_20_pct": round(within / n * 100),
        "underestimated": sum(1 for r in ratios if r > 1.2),
        "overestimated": sum(1 for r in ratios if r < 0.8),
        "buckets": buckets,
        "recent_tasks": recent,
    }


def estimate_suggestion(db: Session, raw_estimate: int, project_id: str | None = None) -> dict:
    """Calibrate a raw estimate against the user's own history (closes the loop).

    Applies the historical spent/estimate ratio for tasks of a similar size, or the overall
    median when that size bucket is sparse. Falls back to global history when a project has
    too few completed, estimated tasks. Returns ``suggested_estimate: None`` with a reason
    when there is not enough signal — a number invented from three samples is worse than
    no number.
    """
    tasks = _completed_estimated(db, project_id, 2000)
    basis_scope = "project"
    if project_id and len(tasks) < MIN_CALIBRATION_SAMPLE:
        tasks = _completed_estimated(db, None, 2000)
        basis_scope = "global"

    if len(tasks) < MIN_CALIBRATION_SAMPLE:
        return {
            "raw_estimate": raw_estimate,
            "suggested_estimate": None,
            "reason": "not_enough_history",
            "sample_size": len(tasks),
        }

    # Prefer the ratio of the size bucket the raw estimate falls into.
    bucket_label = None
    bucket_tasks = []
    for label, low, high in ESTIMATE_BUCKETS:
        if raw_estimate >= low and (high is None or raw_estimate <= high):
            bucket_label = label
            bucket_tasks = [t for t in tasks if t.time_estimate >= low and (high is None or t.time_estimate <= high)]
            break

    if len(bucket_tasks) >= MIN_BUCKET_SAMPLE:
        ratio = sum(t.time_spent for t in bucket_tasks) / sum(t.time_estimate for t in bucket_tasks)
        basis = "bucket"
        sample = len(bucket_tasks)
    else:
        ratios = sorted(t.time_spent / t.time_estimate for t in tasks)
        ratio = _median(ratios)
        basis = "overall_median"
        sample = len(ratios)

    return {
        "raw_estimate": raw_estimate,
        "suggested_estimate": max(1, round(raw_estimate * ratio)),
        "ratio": round(ratio, 2),
        "basis": basis,
        "basis_scope": basis_scope,
        "bucket": bucket_label,
        "sample_size": sample,
    }


FINISHED_DAYS = 56


def finished_by_project(
    db: Session, *, now: datetime | None = None, tz_offset: int = 0, project_ids: list[str] | None = None
) -> dict:
    """How many tasks each project finished on each of the last eight weeks' days (ADR-0183).

    Over the same tasks a project's "8 of 12" counts, dated by the log the way a goal's
    climb is (ADR-0181): a task the log never saw being done has no day and is left out.
    A project that finished nothing is absent rather than fifty-six zeros.
    """
    now = now or datetime.now(UTC)
    shift = timedelta(minutes=tz_offset)
    first = (now + shift).date() - timedelta(days=FINISHED_DAYS - 1)
    if project_ids is None:
        project_ids = [row[0] for row in db.query(Node.id).filter(Node.type == graph.NODE_PROJECT)]
    done = {
        pid: [t.id for t in graph.subtree_task_views(db, pid, top_level_only=True) if t.status == "done"]
        for pid in project_ids
    }
    when = finished_at(db, [tid for ids in done.values() for tid in ids])
    out = {}
    for pid, ids in done.items():
        days = [0] * FINISHED_DAYS
        for tid in ids:
            if tid in when and 0 <= (i := ((when[tid] + shift).date() - first).days) < FINISHED_DAYS:
                days[i] += 1
        if any(days):
            out[pid] = days
    return {"from": first.isoformat(), "days": FINISHED_DAYS, "projects": out}


def overview(db: Session, *, project_ids: list[str] | None = None) -> dict:
    """Platform task/project counts, for both doors (ADR-0086).

    The internal router and the v1 router each carried a copy of this, identical
    except for the key scoping the second one applies — so a count added to one was
    absent from the other with nothing to say so. ``project_ids=None`` is unrestricted.

    ``failed_tasks`` and ``high_priority_active_tasks`` are here because
    ``GlobalActivityTicker`` needs them. It used to derive all three of its numbers in
    the browser from ``GET /projects`` with every task embedded — a second definition
    of "overdue" living exactly where ADR-0089 says there is one, and 327KB of payload
    on every page to reach three integers.

    "Active" is :func:`graph.open_status_clause`, not ``notin_(CLOSED_STATUSES)``:
    ``Node.status`` is nullable and SQL drops NULL rows from a ``NOT IN`` (ADR-0142),
    while the Python and JavaScript forms of the same rule keep them.
    """
    now = datetime.now(UTC)
    week_ago = now - timedelta(days=7)

    task_ids = None
    if project_ids is not None:
        task_ids = set()
        for pid in project_ids:
            task_ids |= set(graph.subtree_task_ids(db, pid))

    # Top-level tasks, the way a project's size is counted (ADR-0068); this page used to
    # count subtasks beside their parents, so its totals were nobody else's (ADR-0183).
    def _task_count(*filters):
        q = db.query(func.count(Node.id)).filter(graph.task_type_filter(db), graph.top_level_task_filter(db))
        if task_ids is not None:
            q = q.filter(Node.id.in_(task_ids))
        return (q.filter(*filters).scalar() if filters else q.scalar()) or 0

    every = db.query(Node.id).filter(graph.task_type_filter(db))
    if task_ids is not None:
        every = every.filter(Node.id.in_(task_ids))
    pressing = work_units.tally(db, graph.task_views_for_ids(db, [row[0] for row in every]), now)

    proj_q = db.query(func.count(Node.id)).filter(Node.type == graph.NODE_PROJECT)
    if project_ids is not None:
        proj_q = proj_q.filter(Node.id.in_(project_ids))

    act_q = db.query(ActivityLog.project_id, func.count(ActivityLog.id).label("cnt")).filter(
        ActivityLog.created_at >= week_ago, ActivityLog.project_id.isnot(None)
    )
    if project_ids is not None:
        act_q = act_q.filter(ActivityLog.project_id.in_(project_ids))
    top = act_q.group_by(ActivityLog.project_id).order_by(func.count(ActivityLog.id).desc()).first()
    most_active_project = None
    if top:
        p = graph.get_project(db, top.project_id)
        if p:
            most_active_project = {"id": p.id, "name": p.name, "activity_count": top.cnt}

    return {
        "total_projects": proj_q.scalar() or 0,
        "active_projects": proj_q.filter(Node.status == "active").scalar() or 0,
        "total_tasks": _task_count(),
        "done_tasks": _task_count(Node.status == "done"),
        "in_progress_tasks": _task_count(Node.status == "in_progress"),
        "overdue_tasks": pressing["late"],
        "failed_tasks": pressing["failed"],
        "high_priority_active_tasks": _task_count(Node.priority == "high", graph.open_status_clause()),
        "most_active_project": most_active_project,
    }
