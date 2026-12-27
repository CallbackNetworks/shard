"""Where a project's mountain stands (ADR-0195).

The land under the Overview and a project is drawn in the browser (``scene/terrain.js``,
ADR-0176), and where a project stands on it depends on every active project: the time
axis starts at the oldest work waiting anywhere, and the row a project is given is its
place among all of them. A share page is handed one project, or one person's, so it
cannot work that out, and drew a mountain of its own that the owner had never seen.

This is the server's copy of ``planLand``'s placing, for callers that hold only part of
the range. It answers with what does not depend on the reader's clock (``basis``,
``start``, each project's ``z`` and the moments its open work is anchored to) and the
browser finishes the sum with its own today. The two are held together by mirrored case
tables: ``tests/test_land.py`` and ``scene/__tests__/terrain.test.js``. Change both.
"""

from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Node
from app.services import graph

AXIS = 12
ENOUGH_DATED = 6
MAX_MONTHS = 18
DAY = 86_400_000
_OPEN_EXCEPT = ("done", "failed")
_IN_CHUNK = 500


def _ms(value: datetime | None) -> int | None:
    if value is None:
        return None
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return int(value.timestamp() * 1000)


def _months_back(day: datetime, months: int) -> int:
    """``Date.setUTCMonth(month - n)``: a day the month lacks runs over into the next."""
    index = day.year * 12 + day.month - 1 - months
    first = datetime(index // 12, index % 12 + 1, 1, tzinfo=UTC)
    return _ms(first + timedelta(days=day.day - 1))


def place(projects: list[tuple[str, list[tuple[str | None, int | None, int | None]]]], now: datetime) -> dict:
    """Place ``(id, [(status, due_ms, created_ms)])`` in order. Pure; ``planLand``'s twin.

    Returns ``{"basis", "start", "rows": {id: {"z", "anchors"}}}``. A project with nothing
    to stand on has ``z`` None. ``anchors`` are not cut at today: the reader's today does that.
    """
    day = now.astimezone(UTC).replace(hour=0, minute=0, second=0, microsecond=0)
    today = _ms(day)

    def pick(tasks, which):
        return [t[which] for t in tasks if t[0] not in _OPEN_EXCEPT and t[which] is not None]

    due = [pick(tasks, 1) for _, tasks in projects]
    basis = "due" if sum(1 for row in due for t in row if t <= today) >= ENOUGH_DATED else "added"
    anchors = due if basis == "due" else [pick(tasks, 2) for _, tasks in projects]
    past = [[t for t in row if t <= today] for row in anchors]

    flat = [t for row in past for t in row]
    oldest = max(min(flat), _months_back(day, MAX_MONTHS)) if flat else today - 90 * DAY
    first = datetime.fromtimestamp(min(oldest, today - 28 * DAY) / 1000, tz=UTC)
    start = _ms(datetime(first.year, first.month, 1, tzinfo=UTC))

    def x(t):
        return max(0.0, min(float(AXIS), (t - start) / (today - start) * AXIS))

    standing = []
    for i, row in enumerate(past):
        xs = sorted(x(t) for t in row)
        if xs:
            standing.append((xs[len(xs) >> 1], i))
    # Older pile-ups stand further back. Python's sort is stable, as the browser's is.
    standing.sort(key=lambda pair: pair[0])
    depth = {
        i: (0.2 + n * 5.6 / (len(standing) - 1) if len(standing) > 1 else 3.0) for n, (_, i) in enumerate(standing)
    }
    rows = {pid: {"z": depth.get(i), "anchors": sorted(anchors[i])} for i, (pid, _) in enumerate(projects)}
    return {"basis": basis, "start": start, "rows": rows}


def read(db: Session, also: list[str] | None = None, now: datetime | None = None) -> dict:
    """Every active project placed, and ``also`` (what a link shows) among them.

    The range is the one a project's own page uses: the active projects, and itself. A
    link may show a container that is no project (ADR-0039), which stands among them too.
    """
    ids = [p.id for p in graph.all_projects(db, status="active")]
    ids += [i for i in also or [] if i not in ids]
    held = {pid: graph.subtree_task_ids(db, pid) for pid in ids}
    wanted = list({tid for tids in held.values() for tid in tids})
    facts = {}
    for at in range(0, len(wanted), _IN_CHUNK):
        stmt = select(Node.id, Node.status, Node.due_date, Node.created_at).where(
            Node.id.in_(wanted[at : at + _IN_CHUNK])
        )
        for tid, status, due, created in db.execute(stmt):
            facts[tid] = (status, _ms(due), _ms(created))
    return place([(pid, [facts[tid] for tid in held[pid] if tid in facts]) for pid in ids], now or datetime.now(UTC))
