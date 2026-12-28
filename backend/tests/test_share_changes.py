"""What a share link says changed lately, and what it says of a sprint (ADR-0198)."""

from datetime import UTC, datetime, timedelta

import pytest

from app.models import ActivityLog, Comment
from app.services import graph, share_changes
from app.services.rate_limiter import _share_limiter
from tests.factories import make_project, make_task

NOW = datetime.now(UTC).replace(microsecond=0)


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


def _told(db, *projects, comments=False):
    found = share_changes.read(db, [p.id for p in projects], comments=comments)
    return [(e["kind"], e["title"]) for e in found["events"]]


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
    assert set(body["changes"]["events"][0]) == {"at", "kind", "id", "title", "project_id"}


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
    assert share_changes.read(db, [sample_project.id], comments=False)["cut"] is False
    _task(db, sample_project, "One more", days_ago=8)
    found = share_changes.read(db, [sample_project.id], comments=False)
    assert found["cut"] is True
    assert [e["title"] for e in found["events"]] == ["T0", "T1", "T2"]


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
