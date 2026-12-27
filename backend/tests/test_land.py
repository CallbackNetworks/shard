"""Where a project's mountain stands, worked out on the server for a share page (ADR-0195)."""

from datetime import UTC, datetime, timedelta

import pytest

from app.models import NodeType
from app.services import graph, land
from tests.factories import make_project, make_task

DAY = 86_400_000


def fill(n, at):
    return [at(i) for i in range(n)]


# The same table as `CASES` in frontend/src/scene/__tests__/terrain.test.js. The placing has
# two copies (services/land.py and scene/terrain.js); change both or one table fails.
# (name, now, {project: [(status, due, written down), ...]}, basis, start, {project: (z, standing)})
# `due` and `written down` are days from today; a project with no row has z None.
CASES = [
    (
        "late work piles up where it was due",
        "2026-12-21T12:00:00Z",
        {"a": fill(8, lambda i: ("todo", -100 + i, -120))},
        ("due", "2026-09-01", {"a": (3, 8)}),
    ),
    (
        "with little dated, when work was written down",
        "2026-12-21T12:00:00Z",
        {
            "a": [("todo", -30, -40), ("todo", -20, -40), ("todo", None, -40), ("in_progress", None, -38)],
            "b": [("todo", None, -10), ("todo", None, -9)],
        },
        ("added", "2026-11-01", {"a": (0.2, 4), "b": (5.8, 2)}),
    ),
    (
        "finished and failed work is not waited on",
        "2026-12-21T12:00:00Z",
        {"a": [*fill(6, lambda i: ("todo", -50 + i, -60)), ("done", -70, -80), ("failed", -75, -80)]},
        ("due", "2026-11-01", {"a": (3, 6)}),
    ),
    (
        "what is due later is not standing yet",
        "2026-12-21T12:00:00Z",
        {"a": [*fill(6, lambda i: ("todo", -50 + i, -60)), ("todo", 14, -5)]},
        ("due", "2026-11-01", {"a": (3, 6)}),
    ),
    (
        "older pile-ups stand further back",
        "2026-12-21T12:00:00Z",
        {
            "new": fill(3, lambda i: ("todo", -6 + i, -20)),
            "old": fill(3, lambda i: ("todo", -90 + i, -95)),
            "mid": fill(3, lambda i: ("todo", -45 + i, -50)),
        },
        ("due", "2026-09-01", {"new": (5.8, 3), "old": (0.2, 3), "mid": (3, 3)}),
    ),
    (
        "a project with nothing waiting has no row",
        "2026-12-21T12:00:00Z",
        {"a": fill(6, lambda i: ("todo", -50 + i, -60)), "idle": [("done", -10, -20)], "empty": []},
        ("due", "2026-11-01", {"a": (3, 6), "idle": (None, 0), "empty": (None, 0)}),
    ),
    (
        "the same middle keeps the order given",
        "2026-12-21T12:00:00Z",
        {"z": fill(3, lambda i: ("todo", -40, -50)), "y": fill(3, lambda i: ("todo", -40, -50))},
        ("due", "2026-11-01", {"z": (0.2, 3), "y": (5.8, 3)}),
    ),
    (
        "one ancient task does not stretch the axis",
        "2026-12-21T12:00:00Z",
        {"a": [*fill(6, lambda i: ("todo", -50 + i, -60)), ("todo", -2900, -2910)]},
        ("due", "2025-06-01", {"a": (3, 7)}),
    ),
    (
        "eighteen months back from a day the month lacks",
        "2026-08-31T12:00:00Z",
        {"a": [*fill(6, lambda i: ("todo", -50 + i, -60)), ("todo", -2900, -2910)]},
        ("due", "2025-03-01", {"a": (3, 7)}),
    ),
    ("nothing at all", "2026-12-21T12:00:00Z", {}, ("added", "2026-09-01", {})),
    (
        "only days old, the axis is still four weeks and more",
        "2026-12-21T12:00:00Z",
        {"a": [("todo", None, -3), ("todo", None, -2)]},
        ("added", "2026-11-01", {"a": (3, 2)}),
    ),
]


@pytest.mark.parametrize(("name", "now", "spec", "expected"), CASES, ids=[c[0] for c in CASES])
def test_a_mountain_stands_where_the_browser_stands_it(name, now, spec, expected):
    at = datetime.fromisoformat(now.replace("Z", "+00:00"))
    today = int(at.replace(hour=0, minute=0, second=0, microsecond=0).timestamp() * 1000)

    def ms(days):
        return None if days is None else today + days * DAY

    placed = land.place([(pid, [(s, ms(due), ms(made)) for s, due, made in tasks]) for pid, tasks in spec.items()], at)

    basis, start, rows = expected
    assert placed["basis"] == basis
    assert datetime.fromtimestamp(placed["start"] / 1000, tz=UTC).date().isoformat() == start
    stood = {}
    for pid, row in placed["rows"].items():
        z = None if row["z"] is None else round(row["z"], 3)
        stood[pid] = (z, sum(1 for t in row["anchors"] if t <= today) if z is not None else 0)
    assert stood == rows


def test_the_anchors_still_to_come_are_sent_for_the_reader_to_cut():
    """The server's today is not the reader's: a link opened three days on has its own late."""
    at = datetime(2026, 12, 21, 12, tzinfo=UTC)
    today = int(at.replace(hour=0).timestamp() * 1000)
    tasks = [("todo", today - (50 - i) * DAY, today - 60 * DAY) for i in range(6)] + [("todo", today + 2 * DAY, today)]

    placed = land.place([("a", tasks)], at)

    assert placed["rows"]["a"]["anchors"][-1] == today + 2 * DAY
    assert placed["rows"]["a"]["anchors"] == sorted(placed["rows"]["a"]["anchors"])


class TestTheShareLinkIsPlacedAmongAllTheOwnersProjects:
    """A link shows one project, or one person's; where it stands depends on all of them."""

    def _late(self, db, project, days, n=4):
        for i in range(n):
            make_task(
                db, project_id=project.id, title=f"late {i}", due_date=datetime.now(UTC) - timedelta(days=days + i)
            )

    def test_a_shared_project_keeps_its_row_in_the_whole_range(self, client, db, sample_project):
        older = make_project(db, name="Older, and not shared")
        self._late(db, older, 80)
        self._late(db, sample_project, 10)
        db.commit()
        db.refresh(sample_project)

        body = client.get(f"/share/node/{sample_project.share_token}").json()

        assert [p["id"] for p in body["projects"]] == [sample_project.id]
        assert body["land"]["basis"] == "due"
        # Alone it would stand in the middle (3). Among two it is the nearer one, and the
        # axis starts at the older project's work, which this link does not show.
        assert body["projects"][0]["land"]["z"] == pytest.approx(5.8)
        oldest_here = min(body["projects"][0]["land"]["anchors"])
        assert body["land"]["start"] < oldest_here - 40 * DAY

    def test_the_range_is_the_same_whichever_link_is_read(self, client, db, sample_identity, sample_project):
        other = make_project(db, name="Not this person's")
        self._late(db, other, 60)
        self._late(db, sample_project, 10)
        db.commit()
        db.refresh(sample_project)

        by_project = client.get(f"/share/node/{sample_project.share_token}").json()
        by_person = client.get(f"/share/node/{sample_identity.share_token}").json()

        assert by_person["land"] == by_project["land"]
        assert by_person["projects"][0]["land"] == by_project["projects"][0]["land"]

    def test_it_stands_on_the_work_the_project_page_lists(self, client, db, sample_project):
        """`planLand` reads `tasks` + `nested_tasks`; the server must anchor to the same work."""
        client.post("/api/graph-types/nodes", json={"key": "area", "label": "Area", "roles": ["container"]})
        area = client.post("/api/nodes", json={"type": "area", "title": "Billing"}).json()
        client.post(f"/api/nodes/{sample_project.id}/edges", json={"target_id": area["id"], "rel_type": "contains"})
        late = (datetime.now(UTC) - timedelta(days=5)).isoformat()
        client.post(
            "/api/nodes", json={"type": "task", "title": "one level down", "container_id": area["id"], "due_date": late}
        )
        top = make_task(db, project_id=sample_project.id, title="top")
        make_task(db, project_id=sample_project.id, parent_id=top.id, title="under it")
        make_task(db, project_id=sample_project.id, title="finished", status="done")
        db.commit()
        db.refresh(sample_project)

        page = client.get(f"/api/projects/{sample_project.id}").json()
        listed = [t for t in page["tasks"] + page["nested_tasks"] if t["status"] not in ("done", "failed")]
        shared = client.get(f"/share/node/{sample_project.share_token}").json()

        assert shared["land"]["basis"] == "added"
        assert len(shared["projects"][0]["land"]["anchors"]) == len(listed) == 3

    def test_a_shared_container_that_is_not_a_project_is_placed_too(self, client, db, sample_project):
        """The range is the active projects and whatever else the link shows: a container
        somebody made shareable is no project, and still has to stand somewhere."""
        db.add(NodeType(key="topic", label="Topic", is_builtin=False, roles=["container", "shareable"]))
        db.commit()
        topic = graph.create_node(db, "topic", title="Launch", status="active", share_token="tok-topic")
        for i in range(4):
            task = make_task(db, title=f"late {i}", due_date=datetime.now(UTC) - timedelta(days=10 + i))
            graph.add_edge(db, topic.id, task.id, graph.REL_CONTAINS)
        self._late(db, sample_project, 80)
        db.commit()

        body = client.get("/share/node/tok-topic").json()

        assert body["land"]["basis"] == "due"
        assert body["projects"][0]["land"]["z"] == pytest.approx(5.8)
        assert len(body["projects"][0]["land"]["anchors"]) == 4

    def test_a_link_with_nothing_waiting_is_flat_ground(self, client, db, sample_project):
        db.refresh(sample_project)

        body = client.get(f"/share/node/{sample_project.share_token}").json()

        assert body["projects"][0]["land"] == {"z": None, "anchors": []}
        assert body["land"]["basis"] == "added"
