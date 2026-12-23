"""What happened since the owner left (ADR-0179)."""

from datetime import UTC, datetime, timedelta

import pytest

from app.models import ActivityLog
from app.services import bulletin, graph
from tests.factories import make_project, make_task

NOW = datetime(2026, 12, 22, 10, 5, tzinfo=UTC)
AGENT = "api:laptop:claude"


def ago(hours: float) -> datetime:
    return NOW - timedelta(hours=hours)


@pytest.fixture()
def project(db):
    p = make_project(db, name="Relay")
    db.commit()
    return p


@pytest.fixture()
def log(db):
    def _log(action, at, actor=None, task=None, project=None, **meta):
        row = ActivityLog(
            action=action,
            actor=actor,
            task_id=task.id if task is not None else None,
            project_id=project.id if project is not None else None,
            detail=action,
            meta=meta or None,
            created_at=at,
        )
        db.add(row)
        db.commit()
        return row

    return _log


@pytest.fixture()
def moved(log):
    def _moved(task, status, at, actor):
        return log("task.status_changed", at, actor, task=task, old_status="todo", new_status=status)

    return _moved


def stories(db, **kwargs):
    return {s["id"]: s for s in bulletin.compute(db, now=NOW, **kwargs)["stories"]}


class TestWhenTheOwnerLeft:
    def test_the_write_before_the_first_long_silence(self, db, log):
        log("task.created", ago(40))
        log("task.created", ago(16))
        log("task.created", ago(15.5))
        assert bulletin.left_at(db, NOW) == ago(15.5)

    def test_working_after_coming_back_does_not_forget_the_night(self, db, log):
        log("task.created", ago(15.5))
        log("task.created", ago(1))
        log("task.created", ago(0.2))
        assert bulletin.left_at(db, NOW) == ago(15.5)

    def test_what_others_wrote_in_between_is_not_the_owner_being_there(self, db, log):
        log("task.created", ago(15.5))
        log("task.created", ago(8), AGENT)
        log("rule.executed", ago(6), "workflow", effect_count=1)
        assert bulletin.left_at(db, NOW) == ago(15.5)

    def test_a_first_visit_gets_the_last_day(self, db):
        out = bulletin.compute(db, now=NOW)
        assert out["left"] is False
        assert out["since"] == NOW - timedelta(hours=24)
        assert out["stories"] == []


@pytest.mark.parametrize(
    ("actor", "expected"),
    [
        (None, ("you", "")),
        ("Alex Chen", ("you", "Alex Chen")),
        ("api:laptop", ("agent", "laptop")),
        ("api:laptop:claude", ("agent", "claude")),
        ("assistant", ("agent", "Assistant")),
        ("webhook", ("ci", "CI")),
        ("workflow", ("automation", "")),
        ("scheduler", ("automation", "")),
        ("issue-sync:github", ("automation", "github")),
        ("visitor:ab12", ("visitor", "")),
    ],
)
def test_whose_hand(actor, expected):
    assert bulletin.hand(actor) == expected


class TestStories:
    @pytest.fixture(autouse=True)
    def _left(self, log):
        log("task.created", ago(15.5))

    def test_judged_by_how_it_stands_now(self, db, project, moved):
        # Failed at three, fixed at four: finished work, not a problem.
        fixed = make_task(db, title="Fixed", project_id=project.id, status="done")
        broken = make_task(db, title="Broken", project_id=project.id, status="failed")
        moved(fixed, "failed", ago(7), "webhook")
        moved(fixed, "done", ago(6), "webhook")
        moved(broken, "failed", ago(5), "webhook")
        s = stories(db)
        assert (s[fixed.id]["group"], s[fixed.id]["kind"], s[fixed.id]["failures"]) == ("finished", "done", 1)
        assert (s[broken.id]["group"], s[broken.id]["kind"], s[broken.id]["hand"]) == ("needs_you", "failed", "ci")
        assert s[broken.id]["project_name"] == "Relay"

    def test_a_task_that_went_late_needs_nobody_to_have_written_anything(self, db, project):
        late = make_task(db, title="Late", project_id=project.id, status="todo", due_date=ago(10))
        old = make_task(db, title="Long late", project_id=project.id, status="todo", due_date=ago(400))
        shut = make_task(db, title="Done in time", project_id=project.id, status="done", due_date=ago(10))
        db.commit()
        s = stories(db)
        assert (s[late.id]["group"], s[late.id]["kind"], s[late.id]["at"]) == ("needs_you", "late", ago(10))
        # Already late when the owner left: the Overview's business, not the night's.
        assert old.id not in s and shut.id not in s

    def test_what_needs_the_owner_comes_first_then_the_newest(self, db, project, moved, log):
        done = make_task(db, title="Done", project_id=project.id, status="done")
        early = make_task(db, title="Early", project_id=project.id, status="failed")
        later = make_task(db, title="Later", project_id=project.id, status="failed")
        talk = make_task(db, title="Talk", project_id=project.id, status="todo")
        moved(early, "failed", ago(9), "webhook")
        moved(later, "failed", ago(3), "webhook")
        moved(done, "done", ago(1), AGENT)
        log("comment.created", ago(0.5), AGENT, task=talk)
        order = [s["title"] for s in bulletin.compute(db, now=NOW)["stories"]]
        assert order == ["Later", "Early", "Done", "Talk"]

    def test_the_owners_own_doing_is_not_news(self, db, project, moved):
        mine = make_task(db, title="Mine", project_id=project.id, status="done")
        moved(mine, "done", ago(0.5), None)
        assert mine.id not in stories(db)

    def test_what_changed_nothing_is_not_news(self, db, project, log):
        task = make_task(db, title="Quiet", project_id=project.id, status="todo")
        log("rule.executed", ago(4), "workflow", task=task, effect_count=0)
        log("rule.skipped", ago(4), "workflow", task=task)
        log("share.viewed", ago(4), "visitor:x", project=project)
        out = bulletin.compute(db, now=NOW)
        assert out["stories"] == [] and out["events"] == []

    def test_a_deleted_subject_keeps_its_row_and_loses_its_story(self, db, log):
        log("node.deleted", ago(4), AGENT, node_id="gone")
        out = bulletin.compute(db, now=NOW)
        assert out["stories"] == []
        assert [(e["subject_id"], e["title"]) for e in out["events"]] == [("gone", None)]

    def test_a_project_build_that_failed_needs_the_owner(self, db, project, log):
        log("webhook.container_event", ago(4), "webhook", project=project, status="failed")
        s = stories(db)[project.id]
        assert (s["group"], s["kind"], s["type"]) == ("needs_you", "build_failed", "project")


class TestWork:
    def test_from_the_first_word_to_finishing_or_to_now(self, db, project, moved, log):
        log("task.created", ago(15.5))
        done = make_task(db, title="Done", project_id=project.id, status="done")
        going = make_task(db, title="Going", project_id=project.id, status="in_progress")
        moved(done, "in_progress", ago(9), AGENT)
        moved(done, "done", ago(7), AGENT)
        log("comment.created", ago(6), AGENT, task=done)
        moved(going, "in_progress", ago(5), AGENT)
        work = bulletin.compute(db, now=NOW)["work"]
        # A word after finishing does not reopen it.
        assert [(w["name"], w["start"], w["end"], w["open"]) for w in work] == [
            ("claude", ago(9), ago(7), False),
            ("claude", ago(5), NOW, True),
        ]


class TestFinishedByDay:
    def test_counts_each_task_once_a_day_under_who_closed_it_last(self, db, project, moved):
        a = make_task(db, title="A", project_id=project.id, status="done")
        b = make_task(db, title="B", project_id=project.id, status="done")
        moved(a, "done", ago(30), AGENT)
        moved(a, "todo", ago(29.5), None)
        moved(a, "done", ago(29), None)
        moved(b, "done", ago(1), AGENT)
        out = bulletin.compute(db, now=NOW)["finished"]
        assert len(out["days"]) == bulletin.DAYS
        assert (out["days"][-2]["you"], out["days"][-2]["agents"]) == (1, 0)
        assert (out["days"][-1]["you"], out["days"][-1]["agents"]) == (0, 1)
        assert out["agents"] == [{"name": "claude", "done": 1}]

    def test_a_day_is_the_readers_day(self, db, project, moved):
        task = make_task(db, title="A", project_id=project.id, status="done")
        moved(task, "done", datetime(2026, 12, 21, 17, 0, tzinfo=UTC), AGENT)
        utc = bulletin.compute(db, now=NOW)["finished"]["days"]
        taipei = bulletin.compute(db, now=NOW, tz_offset=480)["finished"]["days"]
        assert (utc[-2]["agents"], utc[-1]["agents"]) == (1, 0)
        assert (taipei[-2]["agents"], taipei[-1]["agents"]) == (0, 1)


class TestBothDoors:
    def _key(self, client, container_id=None):
        res = client.post("/api/api-keys", json={"name": "k", "scopes": ["read"], "container_id": container_id})
        return {"X-API-Key": res.json()["key"]}

    def test_the_same_stories(self, client, db, project, moved):
        task = make_task(db, title="Broken", project_id=project.id, status="failed")
        moved(task, "failed", datetime.now(UTC) - timedelta(hours=2), "webhook")
        inside = client.get("/api/activity/bulletin").json()
        outside = client.get("/api/v1/bulletin", headers=self._key(client)).json()
        assert [s["id"] for s in inside["stories"]] == [task.id]
        assert inside["stories"] == outside["stories"]

    def test_a_scoped_key_reads_only_its_own(self, client, db, project, moved):
        other = make_project(db, name="Other")
        mine = make_task(db, title="Mine", project_id=project.id, status="failed")
        theirs = make_task(db, title="Theirs", project_id=other.id, status="failed", due_date=None)
        for task in (mine, theirs):
            moved(task, "failed", datetime.now(UTC) - timedelta(hours=2), "webhook")
        body = client.get("/api/v1/bulletin", headers=self._key(client, project.id)).json()
        assert [s["id"] for s in body["stories"]] == [mine.id]
        assert {e["subject_id"] for e in body["events"]} == {mine.id}

    def test_projects_are_read_whole(self, db, project, moved):
        parent = make_task(db, title="Parent", project_id=project.id, status="todo")
        child = make_task(db, title="Child", project_id=project.id, status="failed", parent_id=parent.id)
        moved(child, "failed", ago(2), "webhook")
        out = bulletin.compute(db, now=NOW, projects=[graph.get_project(db, project.id)])
        assert child.id in {s["id"] for s in out["stories"]}
