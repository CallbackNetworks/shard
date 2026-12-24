"""A task stands for its subtasks wherever late and failed work is counted (ADR-0183)."""

import hashlib
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.models import ApiKey
from app.services import graph, work_units
from tests.factories import make_project, make_task

NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)

# The same table as `CASES` in frontend/src/utils/__tests__/workUnits.test.js. The rule has
# two copies (services/work_units.py and utils/workUnits.js); change both or one table fails.
# (name, parent, subtasks, reason, days from now its date is read off)
CASES = [
    ("a task alone speaks for itself", {"due": -3}, [], "overdue", -3),
    ("late itself, with late subtasks, counts its own days", {"due": -3}, [{"due": -9}], "overdue", -3),
    ("on time, with a late subtask, is late by the oldest", {"due": 9}, [{"due": -2}, {"due": -5}], "overdue", -5),
    ("a finished late subtask is not late", {}, [{"due": -5, "status": "done"}], None, None),
    ("a failed subtask makes it failed", {}, [{"status": "failed"}], "failed", None),
    ("late beats failed, never both", {"due": -1}, [{"status": "failed"}], "overdue", -1),
    ("a failed task is failed whatever is under it", {"status": "failed"}, [{"due": -5}], "failed", None),
    ("a finished task has nothing left to press", {"status": "done"}, [{"due": -5}, {"status": "failed"}], None, None),
    ("a subtask due this week", {}, [{"due": 3}, {"due": 2}], "due_soon", 2),
    ("a subtask somebody has started", {}, [{"status": "in_progress"}], "in_progress", None),
    ("an urgent subtask", {}, [{"priority": "high"}], "high", None),
    ("nothing pressing anywhere", {}, [{}, {"status": "done"}], None, None),
]


def _row(i, spec):
    due = NOW + timedelta(days=spec["due"]) if "due" in spec else None
    return SimpleNamespace(
        id=f"t{i}", status=spec.get("status", "todo"), priority=spec.get("priority", "medium"), due_date=due
    )


@pytest.mark.parametrize("name,parent,subs,expected,days", CASES, ids=[c[0] for c in CASES])
def test_the_rule(name, parent, subs, expected, days):
    rows = [_row(0, parent), *(_row(i, s) for i, s in enumerate(subs, 1))]
    units = work_units.fold(rows, {r.id: "t0" for r in rows[1:]}, NOW)
    assert len(units) == 1
    assert units[0].reason == expected
    assert units[0].reason_date == (None if days is None else NOW + timedelta(days=days))


def test_subtasks_of_subtasks_count_on_the_top():
    rows = [_row(0, {}), _row(1, {}), _row(2, {"due": -4})]
    (unit,) = work_units.fold(rows, {"t1": "t0", "t2": "t1"}, NOW)
    assert unit.late
    assert unit.subtasks == {"total": 2, "open": 2, "late": 1, "failed": 0}


def test_a_subtask_whose_parent_is_not_here_stands_for_itself():
    (unit,) = work_units.fold([_row(1, {"due": -4})], {"t1": "elsewhere"}, NOW)
    assert unit.late


def test_a_parent_loop_does_not_hang():
    assert work_units.fold([_row(0, {}), _row(1, {})], {"t0": "t1", "t1": "t0"}, NOW) is not None


@pytest.fixture()
def read_key(db):
    raw = "tdp_work_units_key"
    digest = hashlib.sha256(raw.encode()).hexdigest()
    db.add(ApiKey(name="Read Key", key_hash=digest, key_last4=raw[-4:], scopes=["read"], active=True))
    db.commit()
    return {"X-API-Key": raw}


@pytest.fixture()
def family(db):
    """Two units: one on time holding two late subtasks and a failed one, one with only a
    failed subtask. Counted row by row that would be two late and two failed."""
    project = make_project(db, name="Families")
    now = datetime.now(UTC)
    first = make_task(db, project_id=project.id, title="on time", due_date=now + timedelta(days=30))
    for title, fields in (
        ("late a", {"due_date": now - timedelta(days=2)}),
        ("late b", {"due_date": now - timedelta(days=6)}),
        ("broken", {"status": "failed"}),
    ):
        make_task(db, project_id=project.id, parent_id=first.id, title=title, **fields)
    second = make_task(db, project_id=project.id, title="undated")
    make_task(db, project_id=project.id, parent_id=second.id, title="also broken", status="failed")
    db.commit()
    return project


class TestEverySurfaceCountsUnits:
    def test_next_up(self, client, family, read_key):
        body = client.get("/api/v1/next-up", headers=read_key).json()
        assert (body["metrics"]["overdue"], body["metrics"]["failed"], body["metrics"]["open"]) == (1, 1, 2)
        first, second = body["items"]
        assert (first["title"], first["reason"]) == ("on time", "overdue")
        assert first["subtasks"] == {"total": 3, "open": 2, "late": 2, "failed": 1}
        # The oldest of the late subtasks, not the parent's own date a month from now.
        assert first["reason_date"] < first["due_date"]
        assert (second["title"], second["reason"]) == ("undated", "failed")

    def test_analytics(self, client, family, read_key):
        for path, headers in (("/api/analytics/overview", {}), ("/api/v1/analytics/overview", read_key)):
            body = client.get(path, headers=headers).json()
            assert (body["total_tasks"], body["overdue_tasks"], body["failed_tasks"]) == (2, 1, 1)

    def test_project_stats_and_summary(self, client, family, read_key):
        stats = client.get(f"/api/v1/projects/{family.id}/stats", headers=read_key).json()
        assert (stats["total_tasks"], stats["overdue_tasks"]) == (2, 1)
        summary = client.get("/api/v1/summary", headers=read_key).json()
        assert next(p for p in summary["projects"] if p["id"] == str(family.id))["overdue"] == 1

    def test_the_public_page(self, client, db, family):
        from app.models import Node

        token = db.get(Node, family.id).data["share_token"]
        body = client.get(f"/share/node/{token}").json()
        assert (body["summary"]["overdue_tasks"], body["summary"]["failed_tasks"]) == (1, 1)
        assert (body["projects"][0]["late_tasks"], body["projects"][0]["failed_tasks"]) == (1, 1)

    def test_identity_hub(self, client, db, family, sample_identity):
        graph.add_edge(db, sample_identity.id, family.id, graph.REL_OWNS)
        db.commit()
        body = client.get("/api/identities/hub-stats").json()
        assert next(i for i in body["identities"] if i["id"] == str(sample_identity.id))["overdue"] == 1


class TestWorkBelowAProjectIsCountedWhereItsSizeIs:
    """A project's size covers the containers under it (ADR-0065) and nothing listed that
    work, so a row could say "5 of 9" over a list of seven."""

    @pytest.fixture()
    def squad(self, client, db):
        client.post("/api/graph-types/nodes", json={"key": "area", "label": "Area", "roles": ["container"]})
        project = make_project(db, name="Platform")
        make_task(db, project_id=project.id, title="held here")
        db.commit()
        area = client.post("/api/nodes", json={"type": "area", "title": "Frontend Squad"}).json()
        client.post(f"/api/nodes/{project.id}/edges", json={"target_id": area["id"], "rel_type": "contains"})
        late = (datetime.now(UTC) - timedelta(days=3)).isoformat()
        body = {"type": "task", "title": "one level down", "container_id": area["id"], "due_date": late}
        client.post("/api/nodes", json=body)
        return project

    def test_the_project_carries_it_apart_from_its_own(self, client, squad):
        body = client.get(f"/api/projects/{squad.id}").json()
        assert [t["title"] for t in body["tasks"]] == ["held here"]
        assert [(t["title"], t["held_in"]["title"]) for t in body["nested_tasks"]] == [
            ("one level down", "Frontend Squad")
        ]
        assert body["total_tasks"] == len(body["tasks"]) + len(body["nested_tasks"])

    def test_next_up_ranks_it(self, client, squad, read_key):
        body = client.get("/api/v1/next-up", headers=read_key).json()
        assert (body["metrics"]["open"], body["metrics"]["overdue"]) == (2, 1)
        assert (body["items"][0]["title"], body["items"][0]["project_name"]) == ("one level down", "Platform")

    def test_a_task_two_projects_reach_is_filed_where_it_is_held(self, client, db, squad, read_key):
        inner = make_project(db, name="Inner")
        make_task(db, project_id=inner.id, title="broken", status="failed")
        graph.add_edge(db, squad.id, inner.id, graph.REL_CONTAINS)
        db.commit()
        items = client.get("/api/v1/next-up", headers=read_key).json()["items"]
        assert [i["project_name"] for i in items if i["title"] == "broken"] == ["Inner"]


class TestFinishedByProject:
    def _finish(self, client, task_id):
        assert client.patch(f"/api/nodes/{task_id}", json={"status": "done"}).status_code == 200

    def test_counts_top_level_work_on_the_day_it_was_done(self, client, db, sample_project, read_key):
        top = make_task(db, project_id=sample_project.id, title="top")
        sub = make_task(db, project_id=sample_project.id, parent_id=top.id, title="sub")
        make_task(db, project_id=sample_project.id, title="done before the log saw it", status="done")
        idle = make_project(db, name="Idle")
        db.commit()
        for task in (sub, top):
            self._finish(client, task.id)
        for path, headers in (
            ("/api/analytics/finished-by-project", {}),
            ("/api/v1/analytics/finished-by-project", read_key),
        ):
            body = client.get(path, headers=headers).json()
            days = body["projects"][str(sample_project.id)]
            assert len(days) == body["days"] == 56
            assert (days[-1], sum(days)) == (1, 1)
            assert str(idle.id) not in body["projects"]

    def test_reopened_work_is_not_finished(self, client, db, sample_project):
        task = make_task(db, project_id=sample_project.id, title="back again")
        db.commit()
        self._finish(client, task.id)
        client.patch(f"/api/nodes/{task.id}", json={"status": "todo"})
        assert client.get("/api/analytics/finished-by-project").json()["projects"] == {}
