"""A call that creates many tasks is one transaction, with or without a listener.

Every batch door runs the create pipeline with ``commit=False`` and commits once at the
end. The notifier committed anyway: once before each send, so a slow target never holds
the write lock, and once per bell entry. So with an integration subscribed, a batch that
failed half way had already saved its first half and told the integration about it.

``notifier.hold`` writes the delivery rows with the caller's work and starts the sends
once that work has landed.
"""

import asyncio
import hashlib
from unittest.mock import patch

import pytest
from sqlalchemy import event
from sqlalchemy.orm import sessionmaker

from app.models import ApiKey, Integration, Node, Notification, WebhookDelivery
from app.services import graph, notifier, task_mutations
from app.services.assistant_tools import dispatch_tool
from tests.conftest import _test_engine

TITLES = ["batch one", "batch two", "batch three"]
KEY = "tdp_batch_write_key"


@pytest.fixture()
def listeners(db):
    """One webhook and one mail integration, both listening for new tasks."""
    hook = Integration(name="Hook", type="webhook", url="http://hooks.example.invalid/in", events=["task.created"])
    mail = Integration(name="Mail", type="email", url="", events=["task.created"], email_to="ops@example.invalid")
    key = ApiKey(
        name="Batch key",
        key_hash=hashlib.sha256(KEY.encode()).hexdigest(),
        key_last4=KEY[-4:],
        scopes=["read", "write"],
        active=True,
    )
    db.add_all([hook, mail, key])
    db.commit()
    return hook, mail


@pytest.fixture()
def held(monkeypatch):
    """What was handed over for sending once a transaction landed, instead of sending it."""
    handed = []

    async def keep(entries):
        handed.append([kind for kind, *_ in entries])

    monkeypatch.setattr(notifier, "_send_held", keep)
    return handed


def _cycle_of_three(db, project_id):
    cycle = graph.create_cycle(db, project_id, name="Sprint")
    for title in TITLES:
        task = graph.create_task(db, project_id=project_id, title=f"source of {title}")
        graph.add_to_cycle(db, cycle.id, task.id)
    db.commit()
    return cycle


def _v1_bulk(client, db, project_id):
    return client.post(
        f"/api/v1/projects/{project_id}/tasks/bulk",
        json=[{"title": title} for title in TITLES],
        headers={"X-API-Key": KEY},
    )


def _json_import(client, db, project_id):
    return client.post(f"/api/projects/{project_id}/tasks/import", json={"tasks": [{"title": t} for t in TITLES]})


def _trello(client, db, project_id):
    return client.post(f"/api/projects/{project_id}/import/trello", json={"cards": [{"name": t} for t in TITLES]})


def _duplicate(client, db, project_id):
    cycle = _cycle_of_three(db, project_id)
    return client.post(f"/api/projects/{project_id}/cycles/{cycle.id}/duplicate")


DOORS = {"v1 bulk": _v1_bulk, "json import": _json_import, "trello": _trello, "duplicate a cycle": _duplicate}
# An import keeps the rows that worked on purpose (ADR-0092), so it has no "all or nothing".
ALL_OR_NOTHING = {name: door for name, door in DOORS.items() if name != "trello"}


def _new_tasks(db, door):
    if door != "duplicate a cycle":
        return db.query(Node).filter(Node.title.in_(TITLES)).count()
    # The copies carry their sources' titles, so the sources are counted out.
    rows = db.query(Node).filter(Node.title.in_([f"source of {t}" for t in TITLES])).count()
    return max(0, rows - len(TITLES))


@pytest.mark.parametrize("door", DOORS)
def test_a_batch_is_saved_whole_and_then_announced(client, db, sample_project, listeners, held, door):
    """No commit saves part of the batch, and every send waits for the one that saves it."""
    saved = []

    def count(session):
        if not session.in_nested_transaction():
            saved.append(_new_tasks(session, door))

    event.listen(db, "before_commit", count)
    try:
        resp = DOORS[door](client, db, sample_project.id)
    finally:
        event.remove(db, "before_commit", count)
    assert resp.status_code in (200, 201), resp.text
    assert set(saved) <= {0, len(TITLES)}
    assert _new_tasks(db, door) == len(TITLES)
    # One row per task per listener, written with the tasks and still waiting to be sent.
    rows = db.query(WebhookDelivery).all()
    assert len(rows) == 2 * len(TITLES)
    assert {row.status for row in rows} == {"pending"}
    assert len(held) == 1
    assert sorted(held[0]) == ["hook"] * len(TITLES) + ["mail"] * len(TITLES)


@pytest.mark.parametrize("door", ALL_OR_NOTHING)
def test_a_batch_that_fails_half_way_leaves_nothing(client, db, sample_project, listeners, held, door, monkeypatch):
    fire = task_mutations.fire_notifications
    calls = []

    async def second_one_breaks(*args, **kwargs):
        got = await fire(*args, **kwargs)
        calls.append(got)
        if len(calls) == 2:
            raise RuntimeError("the database went away")
        return got

    monkeypatch.setattr(task_mutations, "fire_notifications", second_one_breaks)
    with pytest.raises(RuntimeError):
        DOORS[door](client, db, sample_project.id)
    db.rollback()  # what get_db does when a request raises

    assert calls == [2, 2]
    assert _new_tasks(db, door) == 0
    assert db.query(WebhookDelivery).count() == 0
    assert held == []
    # Holding ended with the transaction: the next notification is sent the usual way.
    assert notifier._HELD not in db.info


@pytest.mark.asyncio
async def test_the_assistants_batch_is_one_transaction_too(db, sample_project, listeners, held):
    commits = []
    event.listen(db, "after_commit", lambda session: commits.append(session.in_nested_transaction()))
    await dispatch_tool(
        "batch_create_tasks",
        {"project_id": sample_project.id, "tasks": [{"title": t, "subtasks": [{"title": "part"}]} for t in TITLES]},
        db,
    )
    await asyncio.sleep(0)
    assert commits.count(False) == 1
    assert len(held) == 1 and len(held[0]) == 4 * len(TITLES)


# ── The notifier itself ──────────────────────────────────────────────────────────────


@pytest.fixture()
def sent(monkeypatch):
    """Send for real up to the socket: webhooks are recorded, the mail server says yes."""
    posted = []

    async def post(delivery_id, url, *_rest):
        posted.append(delivery_id)

    monkeypatch.setattr(notifier, "_send_webhook_background", post)
    monkeypatch.setattr("app.database.SessionLocal", sessionmaker(bind=_test_engine))
    with (
        patch.object(notifier, "smtp_configured", return_value=True),
        patch.object(notifier, "send_email", return_value=True) as mail,
    ):
        yield posted, mail


async def _settle():
    while notifier._sending:
        await asyncio.gather(*list(notifier._sending))


@pytest.mark.asyncio
async def test_held_sends_go_out_once_the_work_has_landed(db, sample_project, listeners, sent):
    posted, mail = sent
    hook, mail_to = listeners
    notifier.hold(db)
    await notifier._dispatch_webhook(db, hook, "task.created", {"event": "task.created"}, background=True)
    await notifier._dispatch_email(db, mail_to, "task.created", {"event": "task.created"})
    notifier._create_notification(db, "task.done", graph.create_task(db, title="T"), sample_project)
    await _settle()
    assert db.in_transaction() and posted == [] and not mail.called

    db.commit()
    await _settle()
    by_integration = {row.integration_id: row for row in db.query(WebhookDelivery).all()}
    assert posted == [by_integration[hook.id].id]
    assert mail.call_count == 1
    assert by_integration[mail_to.id].status == "success"
    assert db.query(Notification).count() == 1
    assert notifier._HELD not in db.info


@pytest.mark.asyncio
async def test_a_rollback_sends_nothing(db, listeners, sent):
    posted, mail = sent
    hook, mail_to = listeners
    notifier.hold(db)
    await notifier._dispatch_webhook(db, hook, "task.created", {"event": "task.created"}, background=True)
    await notifier._dispatch_email(db, mail_to, "task.created", {"event": "task.created"})
    db.rollback()
    await _settle()
    assert posted == [] and not mail.called
    assert db.query(WebhookDelivery).count() == 0
    assert notifier._HELD not in db.info


@pytest.mark.asyncio
async def test_a_savepoint_that_was_rolled_back_takes_its_send_with_it(db, listeners, sent):
    """The rules engine runs each rule in a savepoint; a failed rule must not lose the rest."""
    posted, _ = sent
    hook, _ = listeners
    notifier.hold(db)
    await notifier._dispatch_webhook(db, hook, "task.created", {"n": 1}, background=True)
    with pytest.raises(ValueError):
        with db.begin_nested():
            await notifier._dispatch_webhook(db, hook, "task.created", {"n": 2}, background=True)
            raise ValueError("the rule broke")
    assert notifier._HELD in db.info
    db.commit()
    await _settle()
    kept = db.query(WebhookDelivery).one()
    assert kept.payload == {"n": 1}
    assert posted == [kept.id]


@pytest.mark.asyncio
async def test_without_a_hold_the_row_is_still_committed_before_the_send(db, listeners, sent):
    posted, _ = sent
    hook, _ = listeners
    await notifier._dispatch_webhook(db, hook, "task.created", {"event": "task.created"}, background=True)
    assert not (db.new or db.dirty)
    await asyncio.sleep(0)
    assert posted == [db.query(WebhookDelivery).one().id]
