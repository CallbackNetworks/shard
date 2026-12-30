"""What a share link says changed lately, and what it says of a sprint (ADR-0198)."""

from datetime import UTC, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.models import ActivityLog, Comment
from app.routers.share import reader_zone
from app.services import graph, share_changes
from app.services.rate_limiter import _share_limiter
from tests.factories import make_project, make_task

NOW = datetime.now(UTC).replace(microsecond=0)
#: Yesterday at noon: hours either side of it are the same day in UTC.
NOON = (NOW - timedelta(days=1)).replace(hour=12, minute=0, second=0)


@pytest.fixture(autouse=True)
def _reset_share_rate_limit():
    _share_limiter._hits.clear()
    yield


def _task(db, project, title, *, days_ago=9, status="todo"):
    task = make_task(db, project_id=project.id, title=title, status=status)
    task.created_at = NOW - timedelta(days=days_ago)
    db.flush()
    return task


def _moved(db, task, project, status, *, days_ago, action="task.status_changed"):
    db.add(
        ActivityLog(
            action=action,
            task_id=task.id,
            project_id=project.id,
            actor="api:Secret Agent",
            detail=f'Task "{task.title}" changed via API by api:Secret Agent',
            meta={"new_status": status},
            created_at=NOW - timedelta(days=days_ago),
        )
    )
    db.flush()


def _read(db, *projects, comments=False, zone=UTC):
    return share_changes.read(db, [p.id for p in projects], comments=comments, zone=zone)


def _told(db, *projects, **how):
    return [(n.kind, n.title) for n in _read(db, *projects, **how)]


def _at(db, task, project, *moves):
    """Moves of one task, each ``(hours from noon yesterday, status)``."""
    for hours, status in moves:
        _moved(db, task, project, status, days_ago=(NOW - NOON) / timedelta(days=1) - hours / 24)


def test_says_what_became_of_which_task_newest_first(db, sample_project):
    a = _task(db, sample_project, "A", status="done")
    _moved(db, a, sample_project, "in_progress", days_ago=4)
    _moved(db, a, sample_project, "done", days_ago=1, action="task.done")
    b = _task(db, sample_project, "B", days_ago=2, status="failed")
    _moved(db, b, sample_project, "failed", days_ago=0)
    assert _told(db, sample_project) == [
        ("failed", "B"),
        ("done", "A"),
        ("created", "B"),
        ("in_progress", "A"),
        ("created", "A"),
    ]


def test_the_page_is_not_told_who_or_how(client, db, sample_project):
    a = _task(db, sample_project, "A", status="done")
    _moved(db, a, sample_project, "done", days_ago=1)
    db.commit()
    page = client.get(f"/share/node/{sample_project.share_token}")
    assert "Secret Agent" not in page.text
    body = page.json()
    assert "recent_activity" not in body
    assert set(body["changes"]["events"][0]) == {"at", "day", "kind", "id", "title", "project_id"}


def test_only_work_still_on_the_link_is_named(db, sample_project):
    other = make_project(db, name="Elsewhere")
    moved = _task(db, other, "Moved away")
    _moved(db, moved, sample_project, "in_progress", days_ago=1)
    # Its task is gone, its line in the log is not.
    db.add(ActivityLog(action="task.done", project_id=sample_project.id, task_id=None, created_at=NOW))
    _task(db, sample_project, "Here")
    assert _told(db, sample_project) == [("created", "Here")]
    assert _told(db) == []


def test_work_that_was_over_when_it_was_written_down_is_not_new(db, sample_project):
    _task(db, sample_project, "Old done", status="done")
    _task(db, sample_project, "Old failed", status="failed")
    again = _task(db, sample_project, "Opened again")
    _moved(db, again, sample_project, "todo", days_ago=1)
    assert _told(db, sample_project) == [("todo", "Opened again"), ("created", "Opened again")]


def test_comments_only_where_the_page_shows_them(client, db, sample_project):
    a = _task(db, sample_project, "A")
    db.add(Comment(task_id=a.id, body="Hello", author="Ada", created_at=NOW))
    db.commit()
    assert _told(db, sample_project) == [("created", "A")]
    assert _told(db, sample_project, comments=True) == [("commented", "A"), ("created", "A")]

    def kinds():
        body = client.get(f"/share/node/{sample_project.share_token}").json()
        return [e["kind"] for e in body["changes"]["events"]]

    assert kinds() == ["created"]
    link = f"/api/nodes/{sample_project.id}/share/set-guest-notes"
    assert client.post(link, json={"allowed": True}).status_code == 200
    assert kinds() == ["commented", "created"]


def test_says_when_the_list_was_cut_short(db, sample_project, monkeypatch):
    monkeypatch.setattr(share_changes, "MOST", 3)
    for i in range(3):
        _task(db, sample_project, f"T{i}", days_ago=i)
    assert share_changes.newest(_read(db, sample_project))["cut"] is False
    _task(db, sample_project, "One more", days_ago=8)
    found = share_changes.newest(_read(db, sample_project))
    assert found["cut"] is True
    assert [e["title"] for e in found["events"]] == ["T0", "T1", "T2"]


def test_says_when_the_last_day_listed_is_not_all_of_it(db, sample_project, monkeypatch):
    monkeypatch.setattr(share_changes, "MOST", 2)
    for i, days_ago in enumerate((1, 2, 3, 3, 3, 9)):
        _task(db, sample_project, f"T{i}", days_ago=days_ago)
    news = _read(db, sample_project)

    def listed(*back_to):
        found = share_changes.newest(news, *back_to)
        return len(found["events"]), found["cut"], found["split"]

    assert listed() == (2, True, False)
    monkeypatch.setattr(share_changes, "MOST", 3)
    assert listed() == (3, True, True)
    # Asked for a day: back through it, as many again after it, and never part of a day.
    monkeypatch.setattr(share_changes, "MOST", 1)
    day = (NOW - timedelta(days=2)).date()
    assert listed(day) == (5, True, False)
    assert listed(day - timedelta(days=1)) == (6, False, False)
    assert listed(day - timedelta(days=4000)) == (6, False, False)


def test_a_reader_can_ask_for_what_came_before(client, db, sample_project, monkeypatch):
    monkeypatch.setattr(share_changes, "MOST", 1)
    for i in range(4):
        _task(db, sample_project, f"T{i}", days_ago=i * 3)
    commented = _task(db, sample_project, "Said", days_ago=20)
    db.add(Comment(task_id=commented.id, body="Hello", author="Ada", created_at=NOW - timedelta(days=10)))
    db.commit()
    link = f"/share/node/{sample_project.share_token}"
    assert [e["title"] for e in client.get(link).json()["changes"]["events"]] == ["T0"]
    day = (NOW - timedelta(days=3)).date().isoformat()
    page = client.get(f"{link}/changes", params={"back_to": day}).json()
    assert [e["title"] for e in page["events"]] == ["T0", "T1", "T2"]
    assert (page["cut"], page["split"]) == (True, False)
    every = client.get(f"{link}/changes", params={"back_to": "2001-01-01"}).json()
    # What the page does not show is not listed here either.
    assert [e["title"] for e in every["events"]] == ["T0", "T1", "T2", "T3", "Said"]
    assert {e["kind"] for e in every["events"]} == {"created"}
    assert client.get(f"{link}/changes", params={"back_to": "yesterday"}).status_code == 422


def test_what_came_before_is_behind_the_same_gates(client, db, sample_project):
    _task(db, sample_project, "A")
    db.commit()
    link, ask = f"/share/node/{sample_project.share_token}", {"back_to": "2001-01-01"}
    owner = f"/api/nodes/{sample_project.id}/share"
    assert client.get("/share/node/nobody/changes", params=ask).status_code == 404
    assert client.post(f"{owner}/set-pin", json={"pin": "4321"}).status_code == 200
    assert client.get(f"{link}/changes", params=ask).status_code == 403
    assert client.post(f"{link}/verify", json={"pin": "4321"}).status_code == 200
    assert len(client.get(f"{link}/changes", params=ask).json()["events"]) == 1
    gone = (NOW - timedelta(days=1)).isoformat()
    assert client.post(f"{owner}/set-expiry", json={"expires_at": gone}).status_code == 200
    assert client.get(f"{link}/changes", params=ask).status_code == 410


def test_what_came_before_follows_every_project_of_an_identity(client, db, sample_identity):
    for name, status in (("One", "active"), ("Two", "active"), ("Put away", "archived")):
        project = make_project(db, name=name, status=status)
        graph.add_edge(db, sample_identity.id, project.id, "owns")
        _task(db, project, f"In {name}")
    db.commit()
    link = f"/share/node/{sample_identity.share_token}"
    page = client.get(link).json()["changes"]
    assert sorted(e["title"] for e in page["events"]) == ["In One", "In Two"]
    assert client.get(f"{link}/changes", params={"back_to": "2001-01-01"}).json() == page


@pytest.mark.parametrize(
    ("moves", "told"),
    [
        ([(-3, "in_progress"), (1, "done")], "done"),
        ([(-3, "done"), (1, "todo")], "todo"),
        ([(-3, "failed"), (1, "done"), (2, "in_progress")], "in_progress"),
    ],
)
def test_a_day_says_a_task_once_by_where_it_was_left(db, sample_project, moves, told):
    task = _task(db, sample_project, "A")
    _at(db, task, sample_project, *moves)
    db.add(Comment(task_id=task.id, body="Hello", author="Ada", created_at=NOON + timedelta(hours=5)))
    db.flush()
    assert _told(db, sample_project, comments=True) == [(told, "A"), ("created", "A")]


def test_new_work_is_new_until_it_moves(db, sample_project):
    back, begun = _task(db, sample_project, "Back"), _task(db, sample_project, "Begun")
    back.created_at = begun.created_at = NOON - timedelta(hours=6)
    _at(db, back, sample_project, (1, "todo"))
    _at(db, begun, sample_project, (2, "in_progress"))
    assert _told(db, sample_project) == [("in_progress", "Begun"), ("created", "Back")]


def test_one_restless_task_does_not_crowd_the_others_out(db, sample_project, monkeypatch):
    monkeypatch.setattr(share_changes, "MOST", 3)
    restless = _task(db, sample_project, "Restless")
    _at(db, restless, sample_project, *[(i / 60, ("in_progress", "todo")[i % 2]) for i in range(20)])
    _task(db, sample_project, "Quiet", days_ago=4)
    found = share_changes.newest(_read(db, sample_project))
    assert [e["title"] for e in found["events"]] == ["Restless", "Quiet", "Restless"]
    assert found["cut"] is False


def test_a_day_is_the_readers(db, sample_project):
    task = _task(db, sample_project, "A", days_ago=30)
    # Ten at night in London is the next morning in Taipei, and still the afternoon in Denver.
    _at(db, task, sample_project, (10, "in_progress"))
    late = NOON.date().isoformat()
    after = (NOON.date() + timedelta(days=1)).isoformat()
    for name, day in (("Asia/Taipei", after), ("UTC", late), ("America/Denver", late)):
        zone = ZoneInfo(name)
        news = _read(db, sample_project, zone=zone)
        assert news[0].day == day
        assert share_changes.per_day(news, zone, days=7) == {(sample_project.id, day): 1}


def test_the_pictures_count_what_activity_lists(client, db, sample_project):
    a, gone = _task(db, sample_project, "A", days_ago=6), _task(db, sample_project, "Gone", days_ago=3)
    _at(db, a, sample_project, (-4, "in_progress"), (-2, "todo"), (3, "done"))
    _at(db, gone, sample_project, (0, "in_progress"))
    db.delete(gone)
    db.commit()
    for zone in ("Asia/Taipei", "America/Los_Angeles", "Asia/Calcutta"):
        body = client.get(f"/share/node/{sample_project.share_token}", params={"tz": zone}).json()
        listed = [e["day"] for e in body["changes"]["events"]]
        assert [e["title"] for e in body["changes"]["events"]] == ["A"] * len(listed)
        [row] = body["analytics"]["by_project"]
        for picture in (body["analytics"]["heatmap"], row["days"]):
            assert {d["date"]: d["count"] for d in picture} == {day: listed.count(day) for day in listed}


def test_the_four_weeks_are_the_days_activity_lists(client, db, sample_project):
    """Work on either side of the reader's first midnight: "since Dec 1" counts all of Dec 1
    and nothing of Nov 30, whatever the hour is now."""
    for name in ("Asia/Taipei", "America/Los_Angeles"):
        zone = ZoneInfo(name)
        first = datetime.now(zone).date() - timedelta(days=27)
        midnight = datetime.combine(first, time(), zone).astimezone(UTC)
        project = make_project(db, name=name)
        for title, minutes in (("in", 1), ("out", -1)):
            _task(db, project, title, status="todo").created_at = midnight + timedelta(minutes=minutes)
            done = _task(db, project, f"{title}, done", days_ago=90, status="done")
            _moved(db, done, project, "done", days_ago=(NOW - midnight) / timedelta(days=1) - minutes / 1440)
        db.commit()
        body = client.get(f"/share/node/{project.share_token}", params={"tz": name}).json()
        pile, since = body["analytics"]["pile"], first.isoformat()
        assert datetime.fromisoformat(pile["recent_from"]) == midnight
        listed = [e["kind"] for e in body["changes"]["events"] if e["day"] >= since]
        assert sorted(listed) == ["created", "done"]
        assert pile["recent"] == {"came_in": 1, "finished": 1, "failed": 0}


def test_a_page_behind_a_pin_is_told_the_same_days(client, db, sample_project):
    task = _task(db, sample_project, "A", days_ago=30)
    _at(db, task, sample_project, (10, "in_progress"))
    db.commit()
    link, zone = f"/share/node/{sample_project.share_token}", {"tz": "Asia/Taipei"}
    open_page = client.get(link, params=zone).json()
    assert client.post(f"/api/nodes/{sample_project.id}/share/set-pin", json={"pin": "4321"}).status_code == 200
    assert "changes" not in client.get(link, params=zone).json()
    page = client.post(f"{link}/verify", params=zone, json={"pin": "4321"}).json()
    assert page["changes"] == open_page["changes"]
    assert page["analytics"]["heatmap"] == open_page["analytics"]["heatmap"]


def test_knows_the_zones_browsers_name():
    # The old names are what Chromium still says for India, Vietnam and Ukraine.
    for name in ("Asia/Taipei", "Asia/Calcutta", "Asia/Saigon", "Europe/Kiev", "America/Buenos_Aires"):
        assert reader_zone(name) == ZoneInfo(name)


@pytest.mark.parametrize("name", [None, "", "Etc/Nowhere", "../../etc/passwd", "/etc/localtime", "a\0b", "a/" * 2000])
def test_a_zone_nobody_knows_turns_no_visitor_away(client, db, sample_project, name):
    db.commit()
    assert reader_zone(name) is UTC
    page = client.get(f"/share/node/{sample_project.share_token}", params={"tz": name} if name else {})
    assert page.status_code == 200


def test_a_sprint_counts_work_finished_after_its_end(client, db, sample_project):
    start, end = NOW - timedelta(days=20), NOW - timedelta(days=5)
    cycle = graph.create_cycle(
        db, project_id=sample_project.id, name="Sprint 1", status="active", start_date=start, end_date=end
    )
    late = _task(db, sample_project, "Late", status="done")
    _moved(db, late, sample_project, "done", days_ago=2)
    for task in (late, _task(db, sample_project, "Open")):
        graph.add_to_cycle(db, cycle.id, task.id)
    db.commit()

    body = client.get(f"/share/node/{sample_project.share_token}").json()
    [sprint] = body["analytics"]["sprints"]
    assert (sprint["id"], sprint["name"], sprint["total"]) == (sample_project.id, "Sprint 1", 2)
    assert (sprint["start"], sprint["end"]) == (start.date().isoformat(), end.date().isoformat())
    assert sprint["done"] == [(NOW - timedelta(days=2)).isoformat()]
    # The same count the project says of its sprint.
    assert body["projects"][0]["active_cycle"]["done_tasks"] == len(sprint["done"])


def test_a_sprint_without_dates_starts_the_moment_it_was_made(client, db, sample_project):
    cycle = graph.create_cycle(db, project_id=sample_project.id, name="Open", status="active")
    db.commit()
    link = f"/share/node/{sample_project.share_token}"
    # One that took nothing on has nothing to say.
    assert client.get(link).json()["analytics"]["sprints"] == []
    graph.add_to_cycle(db, cycle.id, _task(db, sample_project, "A").id)
    db.commit()
    [sprint] = client.get(link).json()["analytics"]["sprints"]
    assert sprint["end"] is None
    assert datetime.fromisoformat(sprint["start"]).tzinfo is not None
