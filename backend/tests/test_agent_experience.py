"""What an agent meets at the API door (ADR-0175).

An agent-persona review drove `/api/v1` and MCP cold and found eight places where a
mistake was answered with 200, or a question had no answer. Each test here is one of
them, phrased as what the agent sends and what it must get back.
"""

import hashlib
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest

from app.models import ApiKey
from app.services import graph, next_up, work_units
from tests.factories import make_task

NOW = datetime(2026, 12, 21, 12, 0, tzinfo=UTC)


def _key(db, name, scopes=("read", "write")):
    raw = f"tdp_test_{name}"
    db.add(
        ApiKey(
            name=name,
            key_hash=hashlib.sha256(raw.encode()).hexdigest(),
            key_last4=raw[-4:],
            scopes=list(scopes),
            active=True,
        )
    )
    db.commit()
    return raw


@pytest.fixture()
def hdr(db):
    return {"X-API-Key": _key(db, "agent_exp")}


@pytest.fixture()
def task(db, sample_project):
    t = make_task(db, project_id=sample_project.id, title="Ship it")
    db.commit()
    return t


class TestAStateTheTypeCannotHoldIsRefused:
    @pytest.mark.parametrize("body", [{"status": "blocked"}, {"status": "in-progress"}, {"priority": "urgent"}])
    def test_task_enum_fields(self, client, hdr, task, body):
        r = client.patch(f"/api/v1/nodes/{task.id}", json=body, headers=hdr)
        assert r.status_code == 422, r.text
        assert "use one of" in r.json()["detail"]

    def test_the_refusal_names_the_allowed_values(self, client, hdr, task):
        r = client.patch(f"/api/v1/nodes/{task.id}", json={"status": "blocked"}, headers=hdr)
        assert "todo, in_progress, done, failed" in r.json()["detail"]

    def test_a_decision_is_held_to_its_own_states(self, client, hdr, sample_project):
        r = client.post(
            "/api/v1/nodes",
            json={"type": "decision", "title": "x", "container_id": sample_project.id, "status": "done"},
            headers=hdr,
        )
        assert r.status_code == 422, r.text
        assert "proposed" in r.json()["detail"]

    def test_a_valid_state_still_writes(self, client, hdr, task):
        r = client.patch(f"/api/v1/nodes/{task.id}", json={"status": "in_progress"}, headers=hdr)
        assert r.status_code == 200, r.text

    def test_a_row_stored_before_the_rule_does_not_take_the_agent_panel_down(self, client, db, hdr, task):
        key = db.query(ApiKey).filter(ApiKey.name == "agent_exp").one()
        graph.update_task(db, task.id, status="blocked", assigned_agent_key_id=key.id)
        db.commit()
        r = client.get("/api/api-keys/agents/summary")
        assert r.status_code == 200, r.text
        mine = next(a for a in r.json() if a["agent_id"] == key.id)
        assert mine["task_counts"]["blocked"] == 1


class TestAKeyATaskDoesNotHaveIsRefused:
    def test_a_typo_is_named_with_the_field_it_meant(self, client, hdr, task):
        r = client.patch(f"/api/v1/nodes/{task.id}", json={"stauts": "done"}, headers=hdr)
        assert r.status_code == 422, r.text
        assert "did you mean 'status'" in r.json()["detail"]
        assert "stauts" not in (client.get(f"/api/v1/nodes/{task.id}", headers=hdr).json()["data"] or {})

    def test_inside_data_too(self, client, hdr, task):
        r = client.patch(f"/api/v1/nodes/{task.id}", json={"data": {"notes": "x"}}, headers=hdr)
        assert r.status_code == 422, r.text

    def test_declared_and_engine_fields_still_write(self, client, hdr, task):
        body = {"description": "d", "assignee": "me", "time_estimate": 30, "agent_notes": "n"}
        r = client.patch(f"/api/v1/nodes/{task.id}", json=body, headers=hdr)
        assert r.status_code == 200, r.text

    def test_a_type_without_the_task_role_keeps_its_free_form_bag(self, client, hdr, sample_project):
        r = client.patch(f"/api/v1/nodes/{sample_project.id}", json={"data": {"anything": 1}}, headers=hdr)
        assert r.status_code == 200, r.text

    def test_progress_refuses_a_misnamed_field(self, client, hdr, task, sample_project):
        url = f"/api/v1/projects/{sample_project.id}/tasks/{task.id}/progress"
        assert client.post(url, json={"percent": 40}, headers=hdr).status_code == 422
        assert client.post(url, json={}, headers=hdr).status_code == 422
        assert client.post(url, json={"progress_pct": 40}, headers=hdr).status_code == 200


class TestAReversedEdgeIsToldToReverse:
    def test_governs_from_the_task_side(self, client, hdr, task, sample_project):
        d = client.post(
            "/api/v1/nodes",
            json={"type": "decision", "title": "D", "container_id": sample_project.id},
            headers=hdr,
        ).json()
        r = client.post(
            f"/api/v1/nodes/{task.id}/edges", json={"target_id": d["id"], "rel_type": "governs"}, headers=hdr
        )
        assert r.status_code == 400, r.text
        detail = r.json()["detail"]
        assert "reverse it" in detail
        assert "use 'contains'" not in detail


class TestASubtaskSentWithItsParentAloneLandsInTheProject:
    def test_it_inherits_the_parents_project(self, client, hdr, task, sample_project):
        r = client.post("/api/v1/nodes", json={"type": "task", "title": "child", "parent_id": task.id}, headers=hdr)
        assert r.status_code == 201, r.text
        assert r.json()["project_ids"] == [sample_project.id]
        listed = client.get(f"/api/v1/projects/{sample_project.id}/tasks", headers=hdr).json()
        assert "child" in [t["title"] for t in listed]


class TestAnAgentCanAskWhoItIs:
    def test_me(self, client, hdr):
        r = client.get("/api/v1/me", headers={**hdr, "X-Agent-Id": "bot-1"})
        assert r.status_code == 200, r.text
        assert r.json()["name"] == "agent_exp"
        assert r.json()["actor"] == "api:agent_exp:bot-1"

    def test_claim_with_me_and_list_mine(self, client, hdr, task, sample_project):
        me = client.get("/api/v1/me", headers=hdr).json()["id"]
        r = client.patch(f"/api/v1/nodes/{task.id}", json={"assigned_agent_key_id": "me"}, headers=hdr)
        assert r.status_code == 200, r.text
        assert r.json()["assigned_agent_key_id"] == me
        mine = client.get(f"/api/v1/projects/{sample_project.id}/tasks?assigned_to=me", headers=hdr).json()
        assert [t["id"] for t in mine] == [task.id]


class TestAFilterForAStateNothingCanHoldIsRefused:
    def test_nodes_listing(self, client, hdr):
        r = client.get("/api/v1/nodes?type=task&status=overdue", headers=hdr)
        assert r.status_code == 422, r.text
        assert "todo" in r.json()["detail"]

    def test_none_is_still_a_filter(self, client, hdr):
        assert client.get("/api/v1/nodes?type=task&status=todo,none", headers=hdr).status_code == 200

    def test_project_task_listing_under_either_name(self, client, hdr, sample_project):
        base = f"/api/v1/projects/{sample_project.id}/tasks"
        assert client.get(f"{base}?status=overdue", headers=hdr).status_code == 422
        assert client.get(f"{base}?status_filter=overdue", headers=hdr).status_code == 422
        assert client.get(f"{base}?priority=urgent", headers=hdr).status_code == 422

    def test_status_is_no_longer_silently_ignored(self, client, hdr, db, task, sample_project):
        make_task(db, project_id=sample_project.id, title="other", status="done")
        db.commit()
        r = client.get(f"/api/v1/projects/{sample_project.id}/tasks?status=done", headers=hdr)
        assert [t["title"] for t in r.json()] == ["other"]


# The same cases as `describe('nextUpReason agrees with the server')` in
# frontend/src/utils/__tests__/commandCenter.test.js. The rule has two copies (see
# services/work_units.py); a change to one that is not made to the other fails one table.
REASON_CASES = [
    ("done is never next", {"status": "done", "due": -3, "priority": "high"}, None),
    ("late and open is overdue", {"status": "todo", "due": -1}, "overdue"),
    ("late and failed is failed, not overdue", {"status": "failed", "due": -1}, "failed"),
    ("failed with no date", {"status": "failed"}, "failed"),
    ("due in three days", {"status": "todo", "due": 3}, "due_soon"),
    ("due in ten days is not this week", {"status": "todo", "due": 10, "priority": "low"}, None),
    ("in progress, no date", {"status": "in_progress"}, "in_progress"),
    ("in progress and due this week is due this week", {"status": "in_progress", "due": 2}, "due_soon"),
    ("high priority alone", {"status": "todo", "priority": "high"}, "high"),
    ("medium priority, nothing else", {"status": "todo", "priority": "medium"}, None),
]


@pytest.mark.parametrize("name,spec,expected", REASON_CASES, ids=[c[0] for c in REASON_CASES])
def test_reason_matches_the_overview(name, spec, expected):
    due = NOW + timedelta(days=spec["due"]) if "due" in spec else None
    task = SimpleNamespace(status=spec["status"], priority=spec.get("priority", "medium"), due_date=due)
    assert work_units.reason(task, NOW) == expected


def test_pick_gives_every_reason_a_turn():
    ranked = [{"reason": "overdue"}] * 10 + [{"reason": "failed"}] * 3
    ranked = [dict(r, i=i) for i, r in enumerate(ranked)]
    picked = next_up.pick(ranked, 7)
    assert [r["reason"] for r in picked].count("failed") == 2
    assert len(picked) == 7


class TestTheNextUpEndpoint:
    def test_counts_and_items(self, client, hdr, db, sample_project):
        now = datetime.now(UTC)
        make_task(db, project_id=sample_project.id, title="late", due_date=now - timedelta(days=1))
        make_task(db, project_id=sample_project.id, title="broken", status="failed")
        make_task(db, project_id=sample_project.id, title="soon", due_date=now + timedelta(days=2))
        make_task(db, project_id=sample_project.id, title="quiet")
        db.commit()
        r = client.get("/api/v1/next-up", headers=hdr)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["metrics"]["overdue"] == 1
        assert body["metrics"]["failed"] == 1
        assert body["metrics"]["due_soon"] == 1
        assert body["metrics"]["open"] == 3
        assert [(i["reason"], i["title"]) for i in body["items"]] == [
            ("overdue", "late"),
            ("failed", "broken"),
            ("due_soon", "soon"),
        ]

    def test_an_archived_project_is_not_counted(self, client, hdr, db, sample_project):
        make_task(db, project_id=sample_project.id, title="x", status="failed")
        graph.update_project(db, sample_project.id, status="archived")
        db.commit()
        assert client.get("/api/v1/next-up", headers=hdr).json()["metrics"]["failed"] == 0


def test_status_filter_takes_a_comma_separated_list_as_documented(client, hdr, db, sample_project):
    make_task(db, project_id=sample_project.id, title="a", status="todo")
    make_task(db, project_id=sample_project.id, title="b", status="in_progress")
    make_task(db, project_id=sample_project.id, title="c", status="done")
    db.commit()
    r = client.get(f"/api/v1/projects/{sample_project.id}/tasks?status_filter=todo,in_progress", headers=hdr)
    assert sorted(t["title"] for t in r.json()) == ["a", "b"]
