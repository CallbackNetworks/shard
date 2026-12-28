"""Is it piling up, how long does it take, are the estimates right (ADR-0184).

The three questions of the Analytics page, answered once for the page, ``/api/v1`` and
the MCP tool. Each part carries a ``state`` and the numbers its sentence is made of; the
reader's side only supplies the words, so no two doors can read the same work differently.

What counts as one task is a project's own size (ADR-0068): top-level tasks, at every
level below it, over the active projects. When a task was finished or failed is what the
log saw (ADR-0181); one that was closed before the log began has no date, so it is left
out of both sides rather than counted as work that came in and never left.
"""

from bisect import bisect_right
from dataclasses import dataclass
from datetime import UTC, datetime, time, timedelta, tzinfo
from math import log

from sqlalchemy.orm import Session

from app.services import graph
from app.services.datetimes import ensure_aware
from app.services.errors import NotFound
from app.services.goal_outlook import closed_at

DAY = timedelta(days=1)
#: How far back the first two angles look, in weeks of seven days ending today.
WEEKS = 26
DAYS = WEEKS * 7
#: What "lately" means here: the last four of those weeks.
RECENT = 4
#: An age past which an open task is said to be old.
MONTH = 30
#: Below this many tasks nothing is drawn or judged; they are written out one by one.
ENOUGH = 5
#: "Hardly anything" is one in four or fewer, seen over at least a month past the first.
RARELY = 4
STALE_VIEW = 2 * MONTH
#: How many points the share-finished line is drawn through.
STEPS = 26
#: Estimates over this many minutes are the long ones, the rest the short ones.
LONG = 150
#: The fewest estimates a judgement may rest on, and how far apart (in points) the long
#: and the short ones must be before the headline is about one of them.
SAMPLE = 3
APART = 15
#: Within this many percent of the estimate is "about as long as you say".
CLOSE = 10
PLANS = (30, 60, 120, 240, 480)


@dataclass
class Piece:
    """One task as this report needs it. Ages and times are in days; ``born`` and ``gone``
    count from the start of the window, so a task older than the window has ``born < 0``."""

    id: str
    title: str
    projects: tuple[str, ...]
    status: str
    born: float
    gone: float | None = None

    @property
    def open(self) -> bool:
        return self.gone is None

    @property
    def done(self) -> bool:
        return self.gone is not None and self.status == "done"

    @property
    def failed(self) -> bool:
        return self.gone is not None and self.status == "failed"

    @property
    def age(self) -> float:
        """How long it took to be closed, or how long it has been open."""
        return (DAYS if self.gone is None else self.gone) - self.born


# ---- one: is it piling up ----


def week_ends(now: datetime, zone: tzinfo) -> list[datetime]:
    """Where the ``WEEKS`` weeks begin and end, one more moment than there are weeks. A week
    is seven of the reader's whole days and the last one ends with today, so what is counted
    "since Dec 1" is what a list of those days adds up to, at whatever hour it is read."""
    tomorrow = now.astimezone(zone).date() + DAY
    return [
        datetime.combine(tomorrow - timedelta(weeks=back), time(), zone).astimezone(UTC)
        for back in range(WEEKS, -1, -1)
    ]


def _day_of(moment: datetime, now: datetime) -> float:
    """A moment in days from the start of the window. Everything goes through here, so what
    happened on the stroke of midnight is the same number as that midnight."""
    return (moment - (now - DAYS * DAY)) / DAY


def _moved(pieces: list[Piece], start: float, end: float) -> dict:
    """What came in and what left from one midnight up to another. Everything here is one
    subtraction: open afterwards = open before + came in - finished - failed."""
    left = [p for p in pieces if p.gone is not None and start <= p.gone < end]
    return {
        "came_in": sum(1 for p in pieces if start <= p.born < end),
        "finished": sum(1 for p in left if p.done),
        "failed": sum(1 for p in left if p.failed),
    }


def _open_at(pieces: list[Piece], day: float) -> int:
    return sum(1 for p in pieces if p.born < day and (p.gone is None or p.gone >= day))


def pile(pieces: list[Piece], now: datetime, zone: tzinfo = UTC) -> dict:
    """``state`` is ``empty``, ``few`` (too few to tell), ``still`` (nothing moved in four
    weeks), ``even``, ``up`` or ``down``. ``zone`` is where the reader's days begin."""
    ends = week_ends(now, zone)
    days = [_day_of(e, now) for e in ends]
    # A young log starts where it starts, not at half a year of nothing.
    first = min((p.born for p in pieces), default=0)
    begin = min(WEEKS - RECENT, max(0, bisect_right(days, first) - 1))
    lately = _moved(pieces, days[-1 - RECENT], days[-1])
    now_open = _open_at(pieces, days[-1])
    net = lately["came_in"] - lately["finished"] - lately["failed"]
    if not pieces:
        state = "empty"
    elif len(pieces) < ENOUGH:
        state = "few"
    elif not any(lately.values()):
        state = "still"
    elif abs(net) <= max(1, now_open * 0.03):
        state = "even"
    else:
        state = "up" if net > 0 else "down"
    return {
        "state": state,
        "tasks": len(pieces),
        "open": now_open,
        "finished": sum(1 for p in pieces if p.done),
        "failed": sum(1 for p in pieces if p.failed),
        "net": net,
        "recent": lately,
        "recent_from": ends[-1 - RECENT],
        "from": ends[begin],
        "open_before": _open_at(pieces, days[begin]),
        "first": now - (DAYS - first) * DAY if first >= days[0] else None,
        "weeks": [
            {
                # A moment of its last day, so that it is read as that day and not the next.
                "to": min(now, ends[i + 1] - timedelta(seconds=1)),
                **_moved(pieces, days[i], days[i + 1]),
                "open": _open_at(pieces, days[i + 1]),
            }
            for i in range(begin, WEEKS)
        ],
    }


# ---- two: how long things take ----


def finished_share(pieces: list[Piece]) -> list[tuple[float, float]]:
    """The share finished by a given age (Kaplan-Meier): an open task counts for as long
    as it has waited, and a failed one until it failed. Averaging the finished ones alone
    would say work is quick precisely when most of it never ends."""
    events = sorted((p.age, not p.done) for p in pieces)
    at_risk, unfinished, out = len(events), 1.0, [(0.0, 0.0)]
    for age, censored in events:
        if not censored:
            unfinished *= 1 - 1 / at_risk
            out.append((age, 1 - unfinished))
        at_risk -= 1
    return out


def _share_at(curve: list[tuple[float, float]], age: float) -> float:
    return curve[bisect_right(curve, (age, 1.0)) - 1][1]


def _stops(far: float, named: list[float]) -> list[float]:
    """The ages the line is drawn through: closer together early, where most of it
    happens. Each named age takes the place of its nearest neighbour, so that what the
    words point at is on the line without a kink beside it."""
    grid = [(i / STEPS) ** 2 * far for i in range(STEPS + 1)]
    for age in named:
        if 0 < age < far:
            nearest = min(range(1, STEPS), key=lambda i: abs(grid[i] ** 0.5 - age**0.5))
            if grid[nearest] in named:
                grid.append(age)
            else:
                grid[nearest] = age
    return sorted(set(grid))


def lasting(pieces: list[Piece]) -> dict:
    """``state`` is ``empty``, ``unfinished`` (nothing finished yet), ``few``, ``stale``
    (past a month hardly anything is finished), ``slow`` (under half gets finished) or
    ``moving``."""
    waiting = sorted(p.age for p in pieces if p.open)
    past = sum(1 for age in waiting if age > MONTH)
    finished = sum(1 for p in pieces if p.done)
    out = {
        "state": "few",
        "tasks": len(pieces),
        "finished": finished,
        "open": len(waiting),
        "past_month": past,
        "oldest_open": waiting[-1] if waiting else None,
    }
    if not pieces or not finished or len(pieces) < ENOUGH:
        if not pieces:
            out["state"] = "empty"
        elif not finished:
            out["state"] = "unfinished"
        if len(pieces) < ENOUGH:
            out["each"] = [
                {
                    "id": p.id,
                    "title": p.title,
                    "status": "open" if p.open else p.status,
                    "age": p.age,
                    "project_id": p.projects[0],
                }
                for p in sorted(pieces, key=lambda p: p.born)
            ]
        return out

    curve = finished_share(pieces)
    far = min(float(DAYS), max(7.0, max(p.age for p in pieces)))
    end = _share_at(curve, far)
    half = next((age for age, share in curve if share >= 0.5 and age <= far), None)
    by_month = _share_at(curve, MONTH)
    reached = sum(1 for p in pieces if p.age > MONTH)
    # Of what was still open after a month, how much has been finished since.
    later = (end - by_month) / (1 - by_month) if by_month < 1 else 0.0
    rarely = later <= 0 or round(1 / later) >= RARELY
    stale = past > 0 and reached >= ENOUGH and far >= STALE_VIEW and rarely
    ages = _stops(far, [float(MONTH)] + ([half] if half else []))
    out.update(
        state="stale" if stale else "slow" if half is None else "moving",
        far=far,
        share=end,
        half=half,
        share_month=by_month if far > MONTH else None,
        # Only when enough tasks ever got that old to say so.
        later=later if past and reached >= ENOUGH and far >= STALE_VIEW else None,
        curve=[{"age": a, "share": _share_at(curve, a), "open_past": sum(1 for w in waiting if w > a)} for a in ages],
        waiting=waiting,
    )
    return out


# ---- three: how good the estimates are ----


def _ratio(rows: list[dict]) -> float:
    return sum(r["took"] for r in rows) / sum(r["said"] for r in rows)


def _over(rows: list[dict]) -> int:
    """How much longer than said these took, in percent; negative is less."""
    return round((_ratio(rows) - 1) * 100)


def guess(own: list[dict], every: list[dict]) -> dict:
    """``state`` is ``empty``, ``few``, ``right``, ``over`` or ``under``. One ratio stands
    behind every word: all the time taken over all the time said.

    When it is the long ones (or the short ones) that run over, that is the news and not
    the average, so the headline is about that group; the plan goes by the same groups,
    and no row of it can say something else. Too few in one project falls back to
    everything, and ``fallback`` says so."""
    fallback = len(own) < SAMPLE and len(every) > len(own)
    rows = every if fallback else own
    rows = sorted(rows, key=lambda r: abs(log(r["took"] / r["said"])), reverse=True)
    out = {
        "state": "empty" if not rows else "few",
        "own": len(own),
        "fallback": fallback,
        "tasks": len(rows),
        "said": sum(r["said"] for r in rows),
        "took": sum(r["took"] for r in rows),
        "worst": None,
        "other": None,
        "plan": [],
        "rows": rows,
    }
    if len(rows) < SAMPLE:
        return out

    long = [r for r in rows if r["said"] > LONG]
    short = [r for r in rows if r["said"] <= LONG]
    groups = {"all": rows}
    if min(len(long), len(short)) >= SAMPLE and abs(_over(long) - _over(short)) >= APART:
        if max(abs(_over(long)), abs(_over(short))) > CLOSE:
            groups = {"long": long, "short": short}
    told = sorted(
        (
            {
                "group": name,
                "tasks": len(g),
                "percent": _over(g),
                "least": min(r["said"] for r in g),
                "most": max(r["said"] for r in g),
            }
            for name, g in groups.items()
        ),
        key=lambda g: abs(g["percent"]),
        reverse=True,
    )
    out["worst"] = told[0]
    out["other"] = told[1] if len(told) > 1 else None
    percent = told[0]["percent"]
    out["state"] = "right" if abs(percent) <= CLOSE else "over" if percent > 0 else "under"
    for minutes in PLANS:
        name = "all" if "all" in groups else "long" if minutes > LONG else "short"
        plan = int(minutes * _ratio(groups[name]) / 5 + 0.5) * 5
        out["plan"].append({"said": minutes, "plan": max(5, plan), "group": name})
    return out


# ---- reading it ----


def _pieces(tasks: dict, projects: dict[str, list[str]], now: datetime, dates: dict) -> list[Piece]:
    out = []
    for tid, task in tasks.items():
        born = ensure_aware(task.created_at)
        gone = dates.get(tid)
        if born > now or (graph.is_closed(task.status) and gone is None):
            continue
        out.append(
            Piece(
                id=tid,
                title=task.title,
                projects=tuple(projects[tid]),
                status=task.status,
                born=_day_of(born, now),
                gone=None if gone is None else _day_of(max(gone, born), now),
            )
        )
    return out


def _gather(db: Session, views: dict[str, list], now: datetime) -> tuple[dict, dict, dict, dict, list[Piece]]:
    """The work held by ``views`` (tasks per container): every task once, which containers
    hold it, the top-level ones, when each of those was closed, and the pieces they make."""
    every = {t.id: t for tasks in views.values() for t in tasks}
    held: dict[str, list[str]] = {}
    for holder, tasks in views.items():
        for t in tasks:
            held.setdefault(t.id, []).append(holder)
    under = graph.parent_task_map(db, list(every))
    top = {tid: t for tid, t in every.items() if tid not in under}
    dates: dict = {}
    for status in ("done", "failed"):
        dates.update(closed_at(db, [tid for tid, t in top.items() if t.status == status], status))
    return every, held, top, dates, _pieces(top, held, now, dates)


def pile_of(db: Session, container_ids: list[str], *, now: datetime | None = None, zone: tzinfo = UTC) -> dict:
    """The first answer alone, for the containers named, whatever their type: what a share
    link shows of them (ADR-0197). The same sum ``read`` gives a project."""
    now = now or datetime.now(UTC)
    views = {cid: graph.subtree_task_views(db, cid) for cid in container_ids}
    return pile(_gather(db, views, now)[-1], now, zone)


def read(
    db: Session,
    *,
    project_id: str | None = None,
    within: list[str] | None = None,
    now: datetime | None = None,
    zone: tzinfo = UTC,
) -> dict:
    """The whole report. ``project_id`` narrows the three answers to one project, active
    or not; the ``projects`` rows always cover every active one, so one can be read
    against the rest. ``within`` keeps only those projects (a scoped key, a focus).
    ``zone`` is where the days of the weeks begin."""
    now = now or datetime.now(UTC)
    start = now - DAYS * DAY
    within = None if within is None else set(within)
    chosen = graph.get_project(db, project_id) if project_id else None
    if project_id and chosen is None:
        raise NotFound("Project not found")
    active = [p for p in graph.all_projects(db, status="active") if within is None or p.id in within]
    shown = active + ([chosen] if chosen and chosen.id not in {p.id for p in active} else [])

    views = {p.id: graph.subtree_task_views(db, p.id) for p in shown}
    every, held, top, dates, pieces = _gather(db, views, now)

    names = {p.id: p.name for p in shown}
    # Every finished estimate is a guess of its own, a subtask's included.
    said = [
        {
            "id": t.id,
            "title": t.title,
            "project_id": held[t.id][0],
            "project_name": names[held[t.id][0]],
            "said": t.time_estimate,
            "took": t.time_spent,
        }
        for t in every.values()
        if t.status == "done" and (t.time_estimate or 0) > 0 and (t.time_spent or 0) > 0
    ]
    live = {p.id for p in active}
    all_pieces = [p for p in pieces if live & set(p.projects)]
    all_said = [r for r in said if live & set(held[r["id"]])]
    own_pieces = [p for p in pieces if chosen.id in p.projects] if chosen else all_pieces
    own_said = [r for r in said if chosen.id in held[r["id"]]] if chosen else all_said

    ends = week_ends(now, zone)
    lately, today = _day_of(ends[-1 - RECENT], now), _day_of(ends[-1], now)
    rows = []
    for p in active:
        own = [x for x in pieces if p.id in x.projects]
        if own:
            rows.append(
                {
                    "id": p.id,
                    "name": p.name,
                    "recent": _moved(own, lately, today),
                    "open": _open_at(own, today),
                    "finished": sum(1 for x in own if x.done),
                    "past_month": sum(1 for x in own if x.open and x.age > MONTH),
                }
            )
    # A project inside another is counted in both rows: whoever adds rows up has to know.
    listed = {r["id"] for r in rows}
    for r in rows:
        r["inside"] = sorted(listed & {a.id for a in graph.ancestors_of(db, r["id"])})
    return {
        "from": start,
        "now": now,
        "project": {"id": chosen.id, "name": chosen.name} if chosen else None,
        "left_out": sum(
            1
            for tid, t in top.items()
            if graph.is_closed(t.status) and tid not in dates and set(held[tid]) & ({chosen.id} if chosen else live)
        ),
        "pile": pile(own_pieces, now, zone),
        "time": lasting(own_pieces),
        "guess": guess(own_said, all_said),
        "projects": rows,
    }
