"""An email notification is logged like a webhook delivery (ADR-0188).

Before this the delivery page could only say "not logged" for an email integration: the
mail was sent, or not, and nothing was written down either way.
"""

import asyncio
from unittest.mock import patch

from app.models import Integration, WebhookDelivery
from app.services import delivery_admin, notifier


def _mail(db, **kwargs):
    row = Integration(
        name=kwargs.pop("name", "Ops mail"),
        type="email",
        url="",
        events=["task.done"],
        email_to=kwargs.pop("email_to", "ops@example.invalid, lead@example.invalid"),
        active=kwargs.pop("active", True),
        **kwargs,
    )
    db.add(row)
    db.commit()
    return row


def _send(db, integration, *, configured=True, sent=True, delivery=None):
    with (
        patch.object(notifier, "smtp_configured", return_value=configured),
        patch.object(notifier, "send_email", return_value=sent) as send,
    ):
        ok = asyncio.run(notifier._dispatch_email(db, integration, "task.done", {"event": "task.done"}, delivery))
    return ok, send


def _only(db):
    rows = db.query(WebhookDelivery).all()
    assert len(rows) == 1
    return rows[0]


def test_a_mail_the_server_took_is_logged_as_arrived(db):
    integration = _mail(db)
    ok, send = _send(db, integration)
    row = _only(db)
    assert ok is True
    assert send.call_args.args[0] == ["ops@example.invalid", "lead@example.invalid"]
    assert (row.status, row.error, row.next_retry_at) == ("success", None, None)
    assert row.delivered_at is not None
    assert row.request_url == "mailto:ops@example.invalid,lead@example.invalid"
    assert delivery_admin.reason_of(row) is None


def test_a_mail_the_server_refused_will_be_tried_again(db):
    integration = _mail(db)
    ok, _ = _send(db, integration, sent=False)
    row = _only(db)
    assert ok is False
    assert row.status == "failed" and row.next_retry_at is not None
    assert delivery_admin.state_of(row) == "again"
    assert delivery_admin.reason_of(row) == "mail"


def test_the_last_attempt_gives_up(db):
    integration = _mail(db)
    _send(db, integration, sent=False)
    row = _only(db)
    row.attempt = notifier.MAX_ATTEMPTS
    _send(db, integration, sent=False, delivery=row)
    assert (row.status, row.next_retry_at) == ("dead", None)


def test_no_mail_server_is_given_up_at_once(db):
    integration = _mail(db)
    ok, send = _send(db, integration, configured=False)
    row = _only(db)
    assert ok is False
    send.assert_not_called()
    assert (row.status, row.next_retry_at) == ("dead", None)
    assert delivery_admin.reason_of(row) == "nomail"


def test_nobody_to_send_to_is_given_up_at_once(db):
    integration = _mail(db, email_to=" , ")
    ok, send = _send(db, integration)
    row = _only(db)
    assert ok is False
    send.assert_not_called()
    assert row.status == "dead"
    assert delivery_admin.reason_of(row) == "nobody"


def test_sending_one_again_goes_by_mail_and_keeps_one_row(db):
    integration = _mail(db)
    _send(db, integration, sent=False)
    row = _only(db)
    with (
        patch.object(notifier, "smtp_configured", return_value=True),
        patch.object(notifier, "send_email", return_value=True),
    ):
        got = asyncio.run(delivery_admin.retry(db, row.id))
    assert got.status == "success"
    assert _only(db).next_retry_at is None


def test_the_summary_reads_a_mail_place_like_any_other(db):
    integration = _mail(db)
    _mail(db, name="Old mail", active=False)
    _send(db, integration)
    _send(db, integration, sent=False)
    places = {p["name"]: p for p in delivery_admin.summary(db)["places"]}
    assert places["Ops mail"]["kind"] == "mail"
    assert [(x["state"], x["why"]) for x in places["Ops mail"]["sent"]] == [("ok", None), ("again", "mail")]
    assert places["Old mail"]["kind"] == "off"


def test_a_test_mail_is_logged(db):
    integration = _mail(db)
    with (
        patch.object(notifier, "smtp_configured", return_value=True),
        patch.object(notifier, "send_email", return_value=True),
    ):
        got = asyncio.run(notifier.fire_test_notification(integration, db=db))
    assert got == {"success": True, "recipients": ["ops@example.invalid", "lead@example.invalid"]}
    assert (_only(db).event, _only(db).status) == ("test", "success")


def test_a_test_mail_the_server_refuses_is_given_up_at_once(db):
    """A test is asked once (ADR-0190): nothing sends it again by itself."""
    integration = _mail(db)
    with (
        patch.object(notifier, "smtp_configured", return_value=True),
        patch.object(notifier, "send_email", return_value=False),
    ):
        got = asyncio.run(notifier.fire_test_notification(integration, db=db))
    assert got == {"success": False, "error": "SMTP send failed", "why": "mail"}
    assert (_only(db).status, _only(db).next_retry_at) == ("dead", None)


def test_a_test_mail_with_nobody_to_send_to_says_so_and_logs_nothing(db):
    integration = _mail(db, email_to=" , ")
    with patch.object(notifier, "smtp_configured", return_value=True):
        got = asyncio.run(notifier.fire_test_notification(integration, db=db))
    assert got == {"success": False, "error": "No recipients configured", "why": "nobody"}
    assert db.query(WebhookDelivery).count() == 0


def test_a_test_mail_with_no_mail_server_says_so_and_logs_nothing(db):
    integration = _mail(db)
    with patch.object(notifier, "smtp_configured", return_value=False):
        got = asyncio.run(notifier.fire_test_notification(integration, db=db))
    assert (got["success"], got["why"]) == (False, "nomail")
    assert db.query(WebhookDelivery).count() == 0


def test_the_row_is_committed_before_the_mail_server_is_asked(db):
    """A slow mail server must not hold the database's write lock while it thinks."""
    integration = _mail(db)
    seen = {}

    def send(*_args):
        seen["pending"] = db.in_transaction() and bool(db.new or db.dirty)
        return True

    with (
        patch.object(notifier, "smtp_configured", return_value=True),
        patch.object(notifier, "send_email", side_effect=send),
    ):
        asyncio.run(notifier._dispatch_email(db, integration, "task.done", {"event": "task.done"}))
    assert seen == {"pending": False}
