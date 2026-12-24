"""Does it arrive (ADR-0186): the summary the delivery page and an agent both read,
and sending again what did not."""

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.models import Integration, WebhookDelivery
from app.services import delivery_admin
from app.services.delivery_admin import reason_of, said_of, state_of
from app.services.errors import Invalid

NOW = datetime.now(UTC)


def _integration(db, **kwargs):
    row = Integration(
        name=kwargs.pop("name", "target"),
        type=kwargs.pop("type", "webhook"),
        url=kwargs.pop("url", "https://ci.example.invalid/hook"),
        events=["task.done"],
        active=kwargs.pop("active", True),
        **kwargs,
    )
    db.add(row)
    db.commit()
    return row


def _delivery(db, integration, *, hours=1.0, status="success", **kwargs):
    row = WebhookDelivery(
        integration_id=integration.id,
        event=kwargs.pop("event", "task.done"),
        status=status,
        request_url=integration.url,
        # Read the clock here: a time taken when the module loads is minutes old by the time
        # a full run gets to this file, and "a moment ago" is what several cases are about.
        created_at=datetime.now(UTC) - timedelta(hours=hours),
        **kwargs,
    )
    db.add(row)
    db.commit()
    return row


def _answer(code):
    resp = MagicMock(status_code=code, text="", is_success=code < 300)
    client = AsyncMock()
    client.post = AsyncMock(return_value=resp)
    return client


def _target(*codes):
    """A target that answers each request in turn with one of these codes."""
    clients = iter(_answer(code) for code in codes)
    made = patch("app.services.notifier.httpx.AsyncClient")
    mock = made.start()
    mock.return_value.__aenter__ = AsyncMock(side_effect=lambda: next(clients))
    mock.return_value.__aexit__ = AsyncMock(return_value=False)
    return made


class TestHowADeliveryStands:
    CASES = [
        ({"status": "success"}, "ok", None),
        ({"status": "failed", "status_code": 401, "next_retry_at": NOW}, "again", "key"),
        ({"status": "failed", "status_code": 403}, "gave", "key"),
        ({"status": "dead", "status_code": 404}, "gave", "gone"),
        ({"status": "dead", "status_code": 410}, "gave", "gone"),
        ({"status": "dead", "status_code": 422}, "gave", "body"),
        ({"status": "dead", "status_code": 429}, "gave", "busy"),
        ({"status": "dead", "status_code": 503}, "gave", "down"),
        ({"status": "dead", "status_code": 302}, "gave", "moved"),
        ({"status": "dead", "error": "ReadTimeout"}, "gave", "slow"),
        ({"status": "dead", "error": "The read operation timed out"}, "gave", "slow"),
        ({"status": "dead", "error": "[Errno -2] Name or service not known"}, "gave", "lost"),
    ]

    @pytest.mark.parametrize("fields,state,why", CASES)
    def test_state_and_reason(self, db, fields, state, why):
        row = _delivery(db, _integration(db), **fields)
        assert (state_of(row), reason_of(row)) == (state, why)

    def test_pending_for_a_moment_is_still_being_sent(self, db):
        row = _delivery(db, _integration(db), status="pending", hours=0.01)
        assert state_of(row) == "sending"

    def test_pending_long_after_the_timeout_was_cut_off(self, db):
        row = _delivery(db, _integration(db), status="pending", hours=3)
        assert (state_of(row), reason_of(row)) == ("cut", "cut")

    def test_what_the_target_said(self):
        assert said_of('{"error": "token expired"}') == "token expired"
        assert said_of('{"detail": "unknown event"}') == "unknown event"
        assert said_of("<html>503</html>") is None
        assert said_of('{"error": {"code": 1}}') is None
        assert said_of(None) is None


class TestSummary:
    def test_one_entry_for_each_place_with_its_deliveries_oldest_first(self, db):
        build = _integration(db, name="Build bot")
        _delivery(db, build, hours=5)
        _delivery(db, build, hours=2, status="dead", status_code=401, response_body='{"error":"token expired"}')
        _integration(db, name="Mail", type="email", url="")
        _integration(db, name="Old chat", active=False)
        got = delivery_admin.summary(db)
        assert [(p["name"], p["kind"]) for p in got["places"]] == [
            ("Build bot", "web"),
            ("Mail", "mail"),
            ("Old chat", "off"),
        ]
        place = got["places"][0]
        assert place["host"] == "ci.example.invalid"
        assert [(x["state"], x["why"]) for x in place["sent"]] == [("ok", None), ("gave", "key")]
        assert (place["code"], place["said"]) == (401, "token expired")
        assert got["days"] == 14

    def test_only_the_window_and_nothing_still_being_sent(self, db):
        place = _integration(db)
        _delivery(db, place, hours=24 * 20)
        _delivery(db, place, hours=0.01, status="pending")
        assert delivery_admin.summary(db)["places"][0]["sent"] == []

    def test_carries_neither_payload_nor_headers(self, db):
        place = _integration(db)
        _delivery(db, place, payload={"secret": 1}, request_headers={"X-Key": "k"})
        row = delivery_admin.summary(db)["places"][0]["sent"][0]
        assert set(row) == {"id", "event", "at", "state", "why", "tries", "delivered_at"}

    def test_says_since_when_if_it_stopped_before_the_window(self, db):
        place = _integration(db)
        _delivery(db, place, hours=24 * 30)
        first = _delivery(db, place, hours=24 * 23, status="dead", status_code=404)
        _delivery(db, place, hours=24 * 3, status="dead", status_code=404)
        got = delivery_admin.summary(db)["places"][0]
        assert got["since"] == first.created_at.replace(tzinfo=UTC).isoformat()

    def test_no_since_when_it_stopped_inside_the_window(self, db):
        place = _integration(db)
        _delivery(db, place, hours=50)
        _delivery(db, place, hours=3, status="dead", status_code=404)
        assert delivery_admin.summary(db)["places"][0]["since"] is None

    def test_can_be_narrowed_to_what_a_key_may_see(self, db):
        _integration(db, name="mine")
        _integration(db, name="theirs")
        got = delivery_admin.summary(db, allowed=lambda i: i.name == "mine")
        assert [p["name"] for p in got["places"]] == ["mine"]

    def test_both_doors_serve_it(self, client, db):
        _delivery(db, _integration(db))
        got = client.get("/api/deliveries/summary").json()
        assert got["places"][0]["sent"][0]["state"] == "ok"
        # Not swallowed by /deliveries/{delivery_id}.
        assert client.get("/api/deliveries/summary?days=0").status_code == 422


class TestListing:
    def test_several_statuses_at_once(self, db):
        place = _integration(db)
        for status in ("success", "failed", "dead", "pending"):
            _delivery(db, place, status=status)
        got = delivery_admin.list_deliveries(db, status="failed,dead,pending")
        assert sorted(d.status for d in got) == ["dead", "failed", "pending"]

    def test_each_row_says_how_it_stands(self, db):
        _delivery(db, _integration(db), status="dead", status_code=500)
        row = delivery_admin.list_deliveries(db)[0]
        assert (row.state, row.why) == ("gave", "down")


class TestSendingAgain:
    @pytest.mark.asyncio
    async def test_a_delivery_cut_off_by_a_restart_can_be_sent_again(self, db):
        row = _delivery(db, _integration(db), status="pending", hours=3)
        made = _target(200)
        try:
            got = await delivery_admin.retry(db, row.id)
        finally:
            made.stop()
        assert got.status == "success"

    @pytest.mark.asyncio
    async def test_one_still_being_sent_cannot(self, db):
        row = _delivery(db, _integration(db), status="pending", hours=0.01)
        with pytest.raises(Invalid):
            await delivery_admin.retry(db, row.id)

    @pytest.mark.asyncio
    async def test_arriving_by_hand_leaves_nothing_for_the_scheduler(self, db):
        row = _delivery(db, _integration(db), status="failed", status_code=500, next_retry_at=NOW)
        made = _target(200)
        try:
            await delivery_admin.retry(db, row.id)
        finally:
            made.stop()
        db.refresh(row)
        assert (row.status, row.next_retry_at) == ("success", None)

    @pytest.mark.asyncio
    async def test_all_of_them_go_oldest_first(self, db):
        place = _integration(db)
        newer = _delivery(db, place, hours=2, status="dead")
        older = _delivery(db, place, hours=9, status="failed")
        made = _target(200, 200)
        try:
            got = await delivery_admin.retry_all(db, place.id)
        finally:
            made.stop()
        db.refresh(newer), db.refresh(older)
        assert got == {"retried": 2, "succeeded": 2, "failed": 0, "stopped": False, "remaining": 0, "why": None}
        assert older.delivered_at <= newer.delivered_at

    @pytest.mark.asyncio
    async def test_it_stops_at_the_first_that_fails(self, db):
        place = _integration(db)
        rows = [_delivery(db, place, hours=h, status="dead") for h in (9, 6, 3)]
        made = _target(200, 401)
        try:
            got = await delivery_admin.retry_all(db, place.id)
        finally:
            made.stop()
        for row in rows:
            db.refresh(row)
        assert got == {"retried": 2, "succeeded": 1, "failed": 1, "stopped": True, "remaining": 2, "why": "key"}
        # The third was never sent.
        assert [r.status for r in rows] == ["success", "failed", "dead"]

    @pytest.mark.asyncio
    async def test_only_the_window_and_never_one_still_being_sent(self, db):
        place = _integration(db)
        _delivery(db, place, hours=24 * 20, status="dead")
        _delivery(db, place, hours=0.01, status="pending")
        got = await delivery_admin.retry_all(db, place.id)
        assert got["retried"] == 0
