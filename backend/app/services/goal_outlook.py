"""Will a goal land by its date (ADR-0181).

One account of every goal, for the page, ``/api/v1/goals``, the MCP tool and the
assistant: how much of it is done, how that grew, and where the pace of the last four
weeks puts its end. The forecast is arithmetic the reader can check, so everything it
is made of is returned beside it: ``recent`` finished over ``weeks``, ``left`` to go.

Only what the log dates is dated. A task that was already done when the log began (a
seed, an import) counts as done from the start of the line, and never as recent work.
"""

from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from math import sqrt

from sqlalchemy.orm import Session

from app.models import ActivityLog
from app.services import graph

WEEK = timedelta(days=7)
#: The pace is read off this many weeks, or off the goal's whole life if that is shorter.
WINDOW_WEEKS = 4
#: Below this many finished tasks the forecast is a range and says it is rough.
ENOUGH = 6
#: How long a flat lead-in the line may have before its first dated work.
LEAD = 4 * WEEK
#: At most this many points on the line, however old the goal.
POINTS = 52

OPEN = "active"
REACHED = "completed"
DROPPED = "cancelled"


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


@dataclass
class Outlook:
    """Where one goal stands. ``state`` is one of ``empty`` (nothing attached), ``ready``
    (everything done, not closed), ``still`` (nothing finished lately), ``nodate``,
    ``late`` (past its date), ``slip`` (will miss it), ``close`` (too close to call),
    ``course``, or ``reached`` / ``dropped`` for a goal that is closed."""

    state: str
    started: datetime
    left: int = 0
    recent: int = 0
    weeks: float = WINDOW_WEEKS
    climb: list[dict] = field(default_factory=list)
    lands_at: datetime | None = None
    lands_from: datetime | None = None
    lands_to: datetime | None = None
    rough: bool = False
    past_date: bool = False
    move_to: datetime | None = None
    closed_at: datetime | None = None


def closed_at(db: Session, task_ids: list[str], status: str) -> dict[str, datetime]:
    """When each task last became ``status`` (``done`` or ``failed``), for the ones the
    log saw doing so."""
    if not task_ids:
        return {}
    out: dict[str, datetime] = {}
    ids = list(dict.fromkeys(task_ids))
    for i in range(0, len(ids), 500):
        rows = (
            db.query(ActivityLog.task_id, ActivityLog.action, ActivityLog.meta, ActivityLog.created_at)
            .filter(
                ActivityLog.action.in_(("task.status_changed", f"task.{status}")),
                ActivityLog.task_id.in_(ids[i : i + 500]),
            )
            .order_by(ActivityLog.created_at)
        )
        for task_id, action, meta, at in rows:
            if action == f"task.{status}" or (meta or {}).get("new_status") == status:
                out[task_id] = _utc(at)
    return out


def finished_at(db: Session, task_ids: list[str]) -> dict[str, datetime]:
    """When each task was last marked done, for the ones the log saw being done."""
    return closed_at(db, task_ids, "done")


def _climb(start: datetime, now: datetime, before: int, dated: list[datetime]) -> list[dict]:
    """How many were done by when, a point a week (fewer for an old goal)."""
    span = max(now - start, timedelta(0))
    steps = max(1, min(POINTS, round(span / WEEK) or 1))
    points, k = [], 0
    for i in range(steps + 1):
        at = now if i == steps else start + span * i / steps
        while k < len(dated) and dated[k] <= at:
            k += 1
        points.append({"t": at, "done": before + k})
    return points


def _friday_after(when: datetime) -> datetime:
    """The first Friday a whole day past ``when``: a date that settles the matter."""
    day = datetime(when.year, when.month, when.day, tzinfo=UTC) + timedelta(days=1)
    while day.weekday() != 4:
        day += timedelta(days=1)
    return day


def outlook(
    *,
    status: str,
    created_at: datetime,
    updated_at: datetime,
    target: datetime | None,
    tasks: list,
    done_at: dict[str, datetime],
    now: datetime,
    tz_offset: int = 0,
) -> Outlook:
    """The outlook of one goal from its tasks and the log's dates. Pure, so it is tested
    without a database."""
    shift = timedelta(minutes=tz_offset)
    done = [t for t in tasks if t.status == "done"]
    dated = sorted(done_at[t.id] for t in done if t.id in done_at and done_at[t.id] <= now)
    born = _utc(created_at)
    # The line starts where there is something to see: at the goal's beginning, but no
    # more than four weeks before its first dated work. A goal written down in July whose
    # work began in November would otherwise be four flat months and a climb in a corner.
    first = dated[0] if dated else now
    start = max(min(born, first), first - LEAD)
    total, left = len(tasks), len(tasks) - len(done)
    out = Outlook(state="empty", started=start, left=left)
    out.climb = _climb(start, now, len(done) - len(dated), dated) if total else []

    if status in (REACHED, DROPPED):
        out.state = "reached" if status == REACHED else "dropped"
        out.closed_at = _utc(updated_at)
        return out
    if not total:
        return out
    # A goal is late once its day is over where the reader is, not at midnight UTC.
    due = _utc(target) if target else None
    out.past_date = bool(due and (now + shift).date() > (due + shift).date())
    if not left:
        out.state = "ready"
        return out

    out.weeks = max(1.0, min(float(WINDOW_WEEKS), (now - born) / WEEK))
    since = now - out.weeks * WEEK
    out.recent = sum(1 for at in dated if at >= since)
    if not out.recent:
        out.state = "still"
        return out

    pace = out.recent / out.weeks
    spread = 0.6 / sqrt(out.recent)
    out.lands_at = now + left / pace * WEEK
    out.lands_from = now + left / (pace * (1 + spread)) * WEEK
    out.lands_to = now + left / (pace * (1 - spread)) * WEEK
    out.rough = out.recent < ENOUGH
    out.move_to = _friday_after(out.lands_to)
    if due is None:
        out.state = "nodate"
        out.move_to = None
        return out
    end_of_day = due + timedelta(days=1)
    if out.past_date:
        out.state = "late"
    elif out.lands_from > end_of_day:
        out.state = "slip"
    elif out.lands_to > end_of_day:
        out.state = "close"
    else:
        out.state = "course"
        out.move_to = None
    return out


def read(db: Session, *, now: datetime | None = None, tz_offset: int = 0, within: set[str] | None = None) -> list[dict]:
    """Every goal with its outlook. ``within`` keeps only those goal ids (a scoped key)."""
    now = now or datetime.now(UTC)
    goals = [g for g in graph.all_goals(db) if within is None or g.id in within]
    tasks = {g.id: graph.subtree_task_views(db, g.id, top_level_only=True) for g in goals}
    done_at = finished_at(db, [t.id for views in tasks.values() for t in views if t.status == "done"])
    return [
        {
            "goal": g,
            "outlook": outlook(
                status=g.status,
                created_at=g.created_at,
                updated_at=g.updated_at,
                target=g.target_date,
                tasks=tasks[g.id],
                done_at=done_at,
                now=now,
                tz_offset=tz_offset,
            ),
        }
        for g in goals
    ]


def listing(
    db: Session,
    *,
    status: str | None = None,
    now: datetime | None = None,
    tz_offset: int = 0,
    within: set[str] | None = None,
):
    """``GoalOut`` for every goal: the per-project breakdown and subtree rollup the page
    always had, plus the outlook. Both API doors serve exactly this."""
    from app.schemas import GoalOut, GoalOutlookOut, GoalProjectOut

    out = []
    for row in read(db, now=now, tz_offset=tz_offset, within=within):
        goal = row["goal"]
        if status is not None and goal.status != status:
            continue
        item = GoalOut.model_validate(goal)
        item.projects = [
            GoalProjectOut(
                project_id=p.id, project_name=p.name, progress=graph.container_subtree_stats(db, p.id).progress
            )
            for p in graph.projects_for_goal(db, goal.id)
        ]
        stats = graph.container_subtree_stats(db, goal.id)
        item.progress, item.total_tasks, item.done_tasks = stats.progress, stats.total_tasks, stats.done_tasks
        item.outlook = GoalOutlookOut.model_validate(row["outlook"])
        out.append(item)
    return out
