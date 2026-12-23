"""Will a goal land by its date (ADR-0181)."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import pytest

from app.models import ActivityLog
from app.services import goal_outlook, graph
from tests.factories import make_project, make_task

NOW = datetime(2026, 12, 22, 10, 5, tzinfo=UTC)
DAY = timedelta(days=1)


@dataclass
class T:
    id: str
    status: str = "todo"


def look(tasks, done_at=None, *, target=None, status="active", born=NOW - 70 * DAY, **kw):
    return goal_outlook.outlook(
        status=status,
        created_at=born,
        updated_at=NOW - DAY,
        target=target,
        tasks=tasks,
        done_at=done_at or {},
        now=NOW,
        **kw,
    )


def work(done_days_ago, left):
    """Tasks finished that many days ago, plus ``left`` still to do."""
    done = [T(f"d{i}", "done") for i in range(len(done_days_ago))]
    return done + [T(f"o{i}") for i in range(left)], {
        t.id: NOW - d * DAY for t, d in zip(done, done_days_ago, strict=True)
    }


class TestTheStateOfAGoal:
    def test_nothing_attached_is_not_a_measurement(self):
        o = look([])
        assert (o.state, o.climb, o.lands_at) == ("empty", [], None)

    def test_everything_done_waits_to_be_closed(self):
        tasks, at = work([3, 9], 0)
        assert look(tasks, at, target=NOW + 5 * DAY).state == "ready"

    def test_nothing_finished_lately_is_standing_still(self):
        tasks, at = work([40, 50], 5)
        o = look(tasks, at, target=NOW + 30 * DAY)
        assert (o.state, o.recent, o.lands_at) == ("still", 0, None)

    def test_standing_still_past_its_date_says_so(self):
        tasks, at = work([40], 5)
        assert look(tasks, at, target=NOW - 3 * DAY).past_date is True

    def test_a_pace_with_no_date_to_meet(self):
        tasks, at = work([2, 5, 9], 4)
        o = look(tasks, at)
        assert o.state == "nodate" and o.lands_at is not None and o.move_to is None

    def test_past_its_date(self):
        tasks, at = work([1, 2, 3, 4, 5, 6, 7, 8], 7)
        o = look(tasks, at, target=NOW - 12 * DAY)
        assert o.state == "late" and o.past_date

    def test_the_whole_range_after_the_date_is_slipping(self):
        tasks, at = work([1, 4, 8, 12, 16, 20], 21)
        assert look(tasks, at, target=NOW + 20 * DAY).state == "slip"

    def test_a_range_that_straddles_the_date_is_too_close_to_call(self):
        tasks, at = work([2, 9, 20], 7)
        o = look(tasks, at, target=NOW + 70 * DAY)
        assert o.lands_from < NOW + 71 * DAY < o.lands_to
        assert o.state == "close"

    def test_the_whole_range_before_the_date_is_on_course(self):
        tasks, at = work([1, 3, 5, 8, 11, 14, 20], 9)
        o = look(tasks, at, target=NOW + 120 * DAY)
        assert o.state == "course" and o.move_to is None

    def test_a_closed_goal_is_not_forecast(self):
        tasks, at = work([2, 3], 4)
        o = look(tasks, at, status="completed")
        assert (o.state, o.lands_at) == ("reached", None) and o.closed_at == NOW - DAY
        assert look(tasks, at, status="cancelled").state == "dropped"


class TestTheForecastCanBeChecked:
    def test_eight_in_four_weeks_with_seven_left_is_three_and_a_half_weeks(self):
        tasks, at = work([1, 4, 8, 11, 15, 18, 22, 26], 7)
        o = look(tasks, at, target=NOW + DAY)
        assert (o.recent, o.left, o.weeks) == (8, 7, 4)
        assert o.lands_at == NOW + timedelta(weeks=3.5)
        assert o.lands_from < o.lands_at < o.lands_to
        assert o.rough is False

    def test_few_finished_tasks_make_a_rough_guess_with_a_wide_range(self):
        few, at = work([3, 10, 20], 7)
        many, at2 = work([1, 4, 8, 11, 15, 18, 22, 26], 7)
        a, b = look(few, at), look(many, at2)
        assert a.rough and not b.rough
        assert (a.lands_to - a.lands_from) / (a.lands_at - NOW) > (b.lands_to - b.lands_from) / (b.lands_at - NOW)

    def test_a_young_goal_is_measured_over_its_own_age(self):
        tasks, at = work([2, 9, 13], 6)
        o = look(tasks, at, born=NOW - 14 * DAY)
        assert o.weeks == 2 and o.recent == 3
        assert o.lands_at == NOW + timedelta(weeks=4)

    def test_the_offered_date_is_a_friday_past_the_whole_range(self):
        tasks, at = work([1, 4, 8, 11, 15, 18, 22, 26], 7)
        o = look(tasks, at, target=NOW - 12 * DAY)
        assert o.move_to.weekday() == 4 and o.move_to > o.lands_to
        assert (o.move_to.hour, o.move_to.minute) == (0, 0)
        # Taking it settles the matter: the same work against that date is on course.
        assert look(tasks, at, target=o.move_to).state == "course"

    def test_a_date_is_over_when_the_day_is_over_where_the_reader_is(self):
        tasks, at = work([1, 2, 3, 4, 5, 6], 3)
        due = datetime(2026, 12, 22, tzinfo=UTC)
        assert look(tasks, at, target=due).past_date is False
        # 10:05 UTC on the 22nd is already the 23rd fourteen hours east.
        assert look(tasks, at, target=due, tz_offset=840).past_date is True


class TestTheClimb:
    def test_it_ends_at_what_is_done_today(self):
        tasks, at = work([1, 20, 45], 4)
        climb = look(tasks, at).climb
        assert climb[-1] == {"t": NOW, "done": 3}
        assert [p["done"] for p in climb] == sorted(p["done"] for p in climb)

    def test_work_the_log_never_saw_is_done_from_the_start_and_is_not_recent(self):
        tasks = [T("a", "done"), T("b", "done"), T("c")]
        o = look(tasks, {})
        assert o.climb[0]["done"] == 2 and o.recent == 0 and o.state == "still"

    def test_it_starts_at_the_first_dated_work_when_that_is_older_than_the_goal(self):
        tasks, at = work([90], 2)
        assert look(tasks, at, born=NOW - 30 * DAY).started == NOW - 90 * DAY

    def test_an_old_goal_starts_four_weeks_before_its_first_dated_work(self):
        tasks, at = work([10, 20], 3)
        assert look(tasks, at, born=NOW - 200 * DAY).started == NOW - 48 * DAY
        # With nothing dated at all there is only the flat line, and four weeks of it.
        assert look([T("a", "done"), T("b")], {}, born=NOW - 200 * DAY).started == NOW - 28 * DAY

    def test_an_old_goal_does_not_grow_points_without_limit(self):
        tasks, at = work([5], 2)
        assert len(look(tasks, at, born=NOW - 900 * DAY).climb) <= goal_outlook.POINTS + 1


@pytest.fixture()
def goal(db):
    project = make_project(db, name="Relay")
    g = graph.create_goal(db, title="Ship the relay", target_date=datetime.now(UTC) + timedelta(days=60))
    graph.link_goal_project(db, g.id, project.id)
    done = [make_task(db, project_id=project.id, title=f"done {i}", status="done") for i in range(3)]
    for i in range(4):
        make_task(db, project_id=project.id, title=f"open {i}")
    for i, task in enumerate(done[:2]):
        db.add(
            ActivityLog(
                action="task.status_changed",
                task_id=task.id,
                project_id=project.id,
                detail="done",
                meta={"new_status": "done"},
                created_at=datetime.now(UTC) - timedelta(days=2 + i),
            )
        )
    db.commit()
    return g


class TestBothDoors:
    def _key(self, client, container_id=None):
        res = client.post("/api/api-keys", json={"name": "k", "scopes": ["read"], "container_id": container_id})
        return {"X-API-Key": res.json()["key"]}

    def test_the_page_and_an_agent_read_the_same_goal(self, client, goal):
        inside = client.get("/api/goals").json()
        outside = client.get("/api/v1/goals", headers=self._key(client)).json()
        assert [g["id"] for g in inside] == [g["id"] for g in outside] == [goal.id]
        a, b = inside[0], outside[0]
        assert (a["total_tasks"], a["done_tasks"]) == (b["total_tasks"], b["done_tasks"]) == (7, 3)
        for key in ("state", "left", "recent", "rough"):
            assert a["outlook"][key] == b["outlook"][key]
        assert (a["outlook"]["left"], a["outlook"]["recent"], a["outlook"]["rough"]) == (4, 2, True)
        # The line starts at the first dated work, with the task the log never saw
        # already on it.
        assert a["outlook"]["climb"][0]["done"] == 2 and a["outlook"]["climb"][-1]["done"] == 3

    def test_one_goal_reads_like_its_row_in_the_list(self, client, goal):
        one = client.get(f"/api/goals/{goal.id}").json()
        assert one["outlook"]["state"] == client.get("/api/goals").json()[0]["outlook"]["state"]

    def test_status_narrows_the_list_at_both_doors(self, client, goal):
        assert client.get("/api/goals", params={"status": "completed"}).json() == []
        assert client.get("/api/v1/goals", params={"status": "completed"}, headers=self._key(client)).json() == []
        assert len(client.get("/api/v1/goals", params={"status": "active"}, headers=self._key(client)).json()) == 1

    def test_a_key_scoped_elsewhere_sees_no_goal(self, client, db, goal):
        other = make_project(db, name="Elsewhere")
        db.commit()
        assert client.get("/api/v1/goals", headers=self._key(client, other.id)).json() == []
        assert len(client.get("/api/v1/goals", headers=self._key(client, goal.id)).json()) == 1

    def test_it_needs_a_key(self, client, goal):
        assert client.get("/api/v1/goals").status_code in (401, 422)
