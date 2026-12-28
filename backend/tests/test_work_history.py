"""Is it piling up, how long does it take, are the estimates right (ADR-0184).

The page prints sentences made of these numbers, so what is pinned here is the arithmetic
and the point at which each sentence stops being allowed.
"""

import hashlib
from datetime import UTC, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import pytest

from app.models import ActivityLog, ApiKey
from app.services import graph, work_history
from app.services.work_history import DAYS, Piece, finished_share, guess, lasting, pile
from tests.factories import make_project, make_task

NOW = datetime(2026, 12, 24, 20, 0, tzinfo=UTC)
DAY = timedelta(days=1)
#: Weeks are whole days: the last one ends with today, four hours from NOW.
MIDNIGHT = datetime(2026, 12, 25, tzinfo=UTC)


def p(born_ago, closed_ago=None, status=None):
    """A task written down that many days ago, and closed that many days ago."""
    status = status or ("todo" if closed_ago is None else "done")
    gone = None if closed_ago is None else DAYS - closed_ago
    return Piece("t", "t", ("p",), status, DAYS - born_ago, gone)


def heap(pieces):
    return pile(pieces, NOW)


class TestIsItPilingUp:
    def test_open_is_always_what_was_open_plus_what_came_in_less_what_left(self):
        r = heap([p(200), p(190, 30), p(100, 20), p(60, 3, "failed"), p(40), p(10), p(2, 1)])
        level = r["open_before"]
        assert level == 2
        for week in r["weeks"]:
            level += week["came_in"] - week["finished"] - week["failed"]
            assert week["open"] == level
        assert level == r["open"] == 3
        assert len(r["weeks"]) == 26 and r["weeks"][-1]["to"] == NOW

    def test_a_failed_task_leaves_on_the_day_it_failed(self):
        r = heap([p(50, 3, "failed")] + [p(60)] * 5)
        assert r["recent"] == {"came_in": 0, "finished": 0, "failed": 1}
        assert (r["net"], r["open"], r["failed"], r["finished"]) == (-1, 5, 1, 0)

    @pytest.mark.parametrize(
        "pieces,state",
        [
            ([], "empty"),
            ([p(3)] * 4, "few"),
            ([p(50)] * 5, "still"),
            ([p(50)] * 5 + [p(3)], "even"),
            ([p(50)] * 5 + [p(3)] * 2, "up"),
            ([p(50)] * 5 + [p(50, 3)] * 2, "down"),
            # One in thirty either way is about even, however many that is.
            ([p(50)] * 100 + [p(3)] * 3, "even"),
            ([p(50)] * 100 + [p(3)] * 4, "up"),
        ],
    )
    def test_the_state_goes_by_the_last_four_weeks(self, pieces, state):
        assert heap(pieces)["state"] == state

    def test_a_young_log_starts_in_the_week_of_its_first_task(self):
        r = heap([p(80)] * 5)
        # Eighty days ago lies in the twelfth week back from the end of today.
        assert r["from"] == MIDNIGHT - 84 * DAY
        assert len(r["weeks"]) == 12 and r["open_before"] == 0
        assert r["first"] == NOW - 80 * DAY

    def test_a_log_a_few_days_old_still_shows_four_weeks(self):
        assert len(heap([p(2)] * 5)["weeks"]) == 4

    def test_four_weeks_are_whole_days_whatever_the_hour(self):
        """Twenty-eight dates and today is the last of them, so the sentence's day is one
        that is counted from its first minute, and the day before it not at all."""
        first = datetime(2026, 11, 27, tzinfo=UTC)
        ago = [(NOW - first) / DAY, (NOW - first + timedelta(minutes=1)) / DAY]
        for hour in (0, 9, 23):
            now = NOW.replace(hour=hour)
            shift = (NOW - now) / DAY
            r = pile([p(a - shift) for a in ago] + [p(90)] * 5, now)
            assert (r["recent_from"], r["recent"]["came_in"]) == (first, 1)
            assert r["weeks"][-4]["came_in"] == 1 and r["weeks"][-5]["came_in"] == 1

    def test_a_day_is_the_readers(self):
        """Four in the morning on the 25th in Taipei: its four weeks begin on the 28th."""
        taipei = ZoneInfo("Asia/Taipei")
        r = pile([p(90)] * 5, NOW, taipei)
        assert r["recent_from"].astimezone(taipei) == datetime(2026, 11, 28, tzinfo=taipei)
        assert [w["to"].astimezone(taipei).day for w in r["weeks"][-3:]] == [11, 18, 25]

    def test_a_week_keeps_its_days_when_the_clocks_change(self):
        zone = ZoneInfo("America/Los_Angeles")
        starts = [e.astimezone(zone) for e in work_history.week_ends(NOW, zone)]
        assert len(starts) == 27 and {(s.hour, s.minute) for s in starts} == {(0, 0)}
        assert {(b.date() - a.date()).days for a, b in zip(starts, starts[1:], strict=False)} == {7}


class TestHowLongItTakes:
    def test_the_share_counts_open_tasks_for_as_long_as_they_have_waited(self):
        # At 2 days one of four is done; the one open for 3 days then drops out of the
        # count, so at 5 days one of the two left is done: 1 - 3/4 * 1/2.
        curve = finished_share([p(12, 10), p(3), p(15, 10), p(40)])
        assert curve == [(0.0, 0.0), (2, 0.25), (5, 0.625)]

    def test_a_failed_task_counts_until_it_failed_and_never_as_finished(self):
        assert finished_share([p(12, 10), p(8, 5, "failed"), p(15, 10)])[-1] == (5, pytest.approx(1.0))
        assert finished_share([p(8, 5, "failed")] * 3) == [(0.0, 0.0)]

    def test_finished_beats_still_open_at_the_same_age(self):
        assert finished_share([p(5), p(15, 10)])[-1] == (5, 0.5)

    def test_half_is_the_age_the_line_crosses_and_the_line_goes_through_it(self):
        r = lasting([p(20, 17)] * 3 + [p(60, 50)] * 3 + [p(100)] * 2)
        assert (r["state"], r["half"]) == ("moving", 10)
        assert {"age": 10, "share": 0.75, "open_past": 2} in r["curve"]
        assert r["curve"][0]["share"] == 0 and r["curve"][-1]["age"] == r["far"] == 100

    def test_past_a_month_hardly_anything_gets_finished(self):
        r = lasting([p(100, 95)] * 10 + [p(100, 55)] + [p(120)] * 9)
        assert r["state"] == "stale"
        assert r["share_month"] == pytest.approx(0.5)
        assert r["later"] == pytest.approx(0.1)
        assert r["past_month"] == 9

    def test_that_sentence_needs_five_tasks_that_reached_a_month(self):
        r = lasting([p(20, 15)] * 10 + [p(120)] * 4)
        assert (r["state"], r["later"], r["past_month"]) == ("moving", None, 4)

    def test_and_a_month_beyond_the_first_to_have_seen_it_in(self):
        """Ten tasks 31 days old have been past a month for one day."""
        assert lasting([p(31, 25)] * 4 + [p(31)] * 6)["state"] == "slow"
        assert lasting([p(61, 55)] * 4 + [p(61)] * 6)["state"] == "stale"

    def test_no_finished_task_means_no_line(self):
        r = lasting([p(40)] * 6)
        assert (r["state"], r["oldest_open"]) == ("unfinished", 40)
        assert "curve" not in r and "each" not in r

    def test_fewer_than_five_are_written_out_oldest_first(self):
        r = lasting([p(3), p(40, 30), p(20, 18, "failed")])
        assert r["state"] == "few"
        assert [(e["status"], e["age"]) for e in r["each"]] == [("done", 10), ("failed", 2), ("open", 3)]
        assert lasting([])["state"] == "empty"

    def test_what_is_open_is_drawn_and_what_failed_is_not(self):
        r = lasting([p(9, 1)] * 5 + [p(12), p(4), p(8, 2, "failed")])
        assert (r["waiting"], r["open"], r["tasks"]) == ([4, 12], 2, 8)


def said(said, took, n=1):
    return [{"id": f"{said}-{took}-{i}", "said": said, "took": took} for i in range(n)]


class TestAreTheEstimatesRight:
    def test_one_ratio_total_over_total(self):
        r = guess(rows := said(60, 90) + said(120, 120) + said(30, 60), rows)
        assert (r["said"], r["took"], r["state"]) == (210, 270, "over")
        assert r["worst"] == {"group": "all", "tasks": 3, "percent": 29, "least": 30, "most": 120}
        assert r["other"] is None
        assert [x["plan"] for x in r["plan"]] == [40, 75, 155, 310, 615]

    def test_when_the_long_ones_run_over_the_headline_and_the_plan_go_by_them(self):
        r = guess(rows := said(240, 360, 3) + said(60, 60, 4), rows)
        assert (r["worst"]["group"], r["worst"]["tasks"], r["worst"]["percent"]) == ("long", 3, 50)
        assert (r["other"]["group"], r["other"]["percent"]) == ("short", 0)
        assert [(x["group"], x["plan"]) for x in r["plan"]] == [
            ("short", 30),
            ("short", 60),
            ("short", 120),
            ("long", 360),
            ("long", 720),
        ]

    def test_two_long_ones_are_not_a_group(self):
        r = guess(rows := said(240, 480, 2) + said(60, 60, 4), rows)
        assert r["worst"]["group"] == "all"

    def test_two_groups_both_about_right_are_one_answer(self):
        """Nine percent over and eight under are seventeen apart and neither is news."""
        r = guess(rows := said(200, 218, 3) + said(100, 92, 3), rows)
        assert (r["worst"]["group"], r["state"]) == ("all", "right")

    def test_the_furthest_off_come_first_in_either_direction(self):
        r = guess(rows := said(60, 66) + said(60, 20) + said(60, 120), rows)
        assert [x["took"] for x in r["rows"]] == [20, 120, 66]

    def test_too_few_in_one_project_falls_back_to_everything_and_says_so(self):
        own = said(60, 60, 2)
        r = guess(own, own + said(60, 120, 4))
        assert (r["fallback"], r["own"], r["tasks"], r["state"]) == (True, 2, 6, "over")
        r = guess(own, own)
        assert (r["fallback"], r["state"], r["plan"], r["worst"]) == (False, "few", [], None)
        assert guess([], [])["state"] == "empty"


@pytest.fixture()
def project(db):
    return make_project(db, name="Shard")


def task(db, project, title, *, born=10, closed=None, status=None, parent=None, **data):
    """A task with its history: written ``born`` days ago, closed ``closed`` days ago."""
    status = status or ("todo" if closed is None else "done")
    row = make_task(
        db,
        title=title,
        status=status,
        project_id=None if parent else project.id,
        parent_id=parent and parent.id,
        **data,
    )
    row.created_at = NOW - born * DAY
    if closed is not None:
        db.add(
            ActivityLog(
                action="task.status_changed",
                task_id=row.id,
                meta={"old_status": "todo", "new_status": status},
                created_at=NOW - closed * DAY,
            )
        )
    db.commit()
    return row


class TestReadingIt:
    def test_the_size_is_the_projects_own(self, db, project):
        """Top-level tasks at every level below it, each once (ADR-0068, ADR-0183)."""
        parent = task(db, project, "parent")
        task(db, project, "child", parent=parent)
        inner = make_project(db, name="Inner")
        graph.add_edge(db, project.id, inner.id, graph.REL_CONTAINS)
        shared = task(db, inner, "deep", born=40)
        graph.add_edge(db, project.id, shared.id, graph.REL_CONTAINS)
        task(db, project, "finished", closed=2)
        db.commit()

        r = work_history.read(db, now=NOW)
        assert (r["pile"]["tasks"], r["pile"]["open"]) == (3, 2)
        rows = {x["name"]: x for x in r["projects"]}
        assert (rows["Shard"]["open"], rows["Shard"]["past_month"], rows["Shard"]["finished"]) == (2, 1, 1)
        assert rows["Inner"]["open"] == 1
        size = graph.container_subtree_stats(db, project.id)
        assert rows["Shard"]["open"] + rows["Shard"]["finished"] == size.total_tasks

    def test_closed_before_the_log_began_is_on_neither_side(self, db, project):
        task(db, project, "seeded", status="done")
        task(db, project, "gave up", status="failed")
        task(db, project, "open")
        r = work_history.read(db, now=NOW)
        assert (r["pile"]["tasks"], r["left_out"], r["time"]["tasks"]) == (1, 2, 1)

    def test_the_stroke_of_midnight_is_the_new_day(self, db, project):
        now = NOW + timedelta(hours=1, minutes=7, seconds=13, microseconds=77)
        for back in range(28):
            row = task(db, project, f"{back} days ago")
            row.created_at = MIDNIGHT - (back + 1) * DAY
        task(db, project, "just before").created_at = MIDNIGHT - 28 * DAY - timedelta(microseconds=1)
        db.commit()
        r = work_history.read(db, now=now)["pile"]
        assert [w["came_in"] for w in r["weeks"][-5:]] == [1, 7, 7, 7, 7]
        assert (r["recent"]["came_in"], r["open"]) == (28, 29)

    def test_a_reopened_task_is_open(self, db, project):
        row = task(db, project, "back again", closed=3)
        row.status = "todo"
        db.commit()
        assert work_history.read(db, now=NOW)["pile"]["open"] == 1

    def test_when_it_failed_is_read_off_the_log(self, db, project):
        task(db, project, "broke", born=20, closed=8, status="failed")
        each = work_history.read(db, now=NOW)["time"]["each"]
        assert [(e["status"], round(e["age"], 6)) for e in each] == [("failed", 12)]

    def test_only_active_projects_count_unless_one_is_asked_for(self, db, project):
        old = make_project(db, name="Old", status="archived")
        task(db, old, "left behind")
        task(db, project, "live")
        assert work_history.read(db, now=NOW)["pile"]["tasks"] == 1
        r = work_history.read(db, now=NOW, project_id=old.id)
        assert (r["project"]["name"], r["pile"]["tasks"]) == ("Old", 1)
        assert [x["name"] for x in r["projects"]] == ["Shard"]

    def test_choosing_a_project_keeps_every_row(self, db, project):
        other = make_project(db, name="Other")
        task(db, project, "a")
        task(db, other, "b")
        r = work_history.read(db, now=NOW, project_id=other.id)
        assert r["pile"]["tasks"] == 1
        assert {x["name"] for x in r["projects"]} == {"Shard", "Other"}
        assert [x["name"] for x in work_history.read(db, now=NOW, within=[other.id])["projects"]] == ["Other"]

    def test_a_project_inside_another_says_so(self, db, project):
        inner = make_project(db, name="Inner")
        graph.add_edge(db, project.id, inner.id, graph.REL_CONTAINS)
        task(db, inner, "held twice")
        r = work_history.read(db, now=NOW)
        rows = {x["name"]: x for x in r["projects"]}
        # One task and two rows holding it: adding the rows up has to be told.
        assert (r["pile"]["open"], rows["Shard"]["open"], rows["Inner"]["open"]) == (1, 1, 1)
        assert (rows["Inner"]["inside"], rows["Shard"]["inside"]) == ([project.id], [])

    def test_a_subtasks_estimate_is_a_guess_too(self, db, project):
        parent = task(db, project, "parent", closed=1, time_estimate=60, time_spent=90)
        task(db, project, "child", closed=1, parent=parent, time_estimate=30, time_spent=30)
        task(db, project, "no time noted", closed=1, time_estimate=30)
        task(db, project, "still open", time_estimate=30, time_spent=30)
        r = work_history.read(db, now=NOW)["guess"]
        assert [(x["title"], x["said"], x["took"], x["project_name"]) for x in r["rows"]] == [
            ("parent", 60, 90, "Shard"),
            ("child", 30, 30, "Shard"),
        ]


def _key(db, raw, container_id=None):
    digest = hashlib.sha256(raw.encode()).hexdigest()
    db.add(
        ApiKey(name=raw, key_hash=digest, key_last4=raw[-4:], scopes=["read"], active=True, container_id=container_id)
    )
    db.commit()
    return {"X-API-Key": raw}


@pytest.fixture()
def read_key(db):
    return _key(db, "tdp_work_history_read")


class TestBothDoors:
    def test_they_give_the_same_answer(self, client, db, project, read_key):
        task(db, project, "a")
        a = client.get("/api/analytics/work-history").json()
        b = client.get("/api/v1/analytics/work-history", headers=read_key).json()
        for part in ("pile", "time", "guess", "projects"):
            assert a[part].keys() == b[part].keys() if isinstance(a[part], dict) else a[part] == b[part]
        assert a["pile"]["open"] == b["pile"]["open"] == 1

    def test_both_count_the_days_of_whoever_asks(self, client, project, read_key):
        for tz_offset in (480, -480):
            zone = timezone(timedelta(minutes=tz_offset))
            for door, headers in (("/api", {}), ("/api/v1", read_key)):
                r = client.get(f"{door}/analytics/work-history?tz_offset={tz_offset}", headers=headers).json()["pile"]
                since = datetime.fromisoformat(r["recent_from"]).astimezone(zone)
                assert (since.hour, since.minute) == (0, 0)
                assert (datetime.now(zone).date() - since.date()).days == 27

    def test_and_the_same_refusal(self, client, read_key):
        a = client.get("/api/analytics/work-history?project_id=nope")
        b = client.get("/api/v1/analytics/work-history?project_id=nope", headers=read_key)
        assert (a.status_code, a.json()) == (b.status_code, b.json()) == (404, {"detail": "Project not found"})

    def test_a_key_sees_only_its_own_projects(self, client, db, project):
        other = make_project(db, name="Other")
        task(db, project, "mine")
        task(db, other, "theirs")
        mine = _key(db, "tdp_work_history_mine", project.id)
        r = client.get("/api/v1/analytics/work-history", headers=mine).json()
        assert (r["pile"]["tasks"], [x["name"] for x in r["projects"]]) == (1, ["Shard"])
        assert client.get(f"/api/v1/analytics/work-history?project_id={other.id}", headers=mine).status_code == 403
