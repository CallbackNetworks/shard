"""Does it arrive (ADR-0186): the summary the delivery page and an agent both read,
and sending again what did not."""

from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from app.models import Integration, WebhookDelivery
from app.services import delivery_admin, notifier, scheduler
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


class TestCutOffByARestart:
    """What a restart cut off goes out once more by itself (ADR-0203)."""

    @staticmethod
    async def _start(db, *answers):
        """A process starting now, against a target that answers (or raises) in turn."""
        client = AsyncMock()
        client.post = AsyncMock(
            side_effect=[
                a if isinstance(a, Exception) else MagicMock(status_code=a, text="", is_success=a < 300)
                for a in answers
            ]
        )
        with patch("app.services.notifier.httpx.AsyncClient") as made:
            made.return_value.__aenter__ = AsyncMock(return_value=client)
            made.return_value.__aexit__ = AsyncMock(return_value=False)
            sent = await notifier.resend_cut(db, before=datetime.now(UTC))
        assert client.post.await_count == sent == len(answers)
        return client.post.await_args_list

    @pytest.mark.asyncio
    async def test_it_is_sent_again_under_the_same_id(self, db):
        row = _delivery(db, _integration(db), status="pending", hours=0.01, payload={"event": "task.done"})
        (call,) = await self._start(db, 200)
        db.refresh(row)
        assert call.kwargs["headers"]["X-Shard-Delivery"] == row.id
        assert call.kwargs["content"] == b'{"event":"task.done"}'
        assert (row.status, row.attempt, row.error) == ("success", 2, None)

    @pytest.mark.asyncio
    async def test_one_that_fails_waits_for_the_hourly_retry(self, db):
        row = _delivery(db, _integration(db), status="pending", hours=0.01)
        await self._start(db, 500)
        db.refresh(row)
        assert (row.status, state_of(row), reason_of(row)) == ("failed", "again", "down")

    @pytest.mark.asyncio
    async def test_cut_off_a_second_time_it_waits_for_a_person(self, db):
        row = _delivery(db, _integration(db), status="pending", hours=1)

        class Killed(BaseException):
            pass

        with patch("app.services.notifier._dispatch_webhook", AsyncMock(side_effect=Killed)):
            with pytest.raises(Killed):
                await notifier.resend_cut(db, before=datetime.now(UTC))
        db.rollback()
        await self._start(db)
        db.refresh(row)
        assert (state_of(row), row.attempt) == ("cut", 2)
        made = _target(200)
        try:
            assert (await delivery_admin.retry(db, row.id)).status == "success"
        finally:
            made.stop()

    @pytest.mark.asyncio
    async def test_one_that_cannot_be_sent_does_not_stop_the_rest(self, db):
        place = _integration(db)
        bad = _delivery(db, place, status="pending", hours=2)
        good = _delivery(db, place, status="pending", hours=1)
        await self._start(db, httpx.InvalidURL("no host"), 200)
        db.refresh(bad), db.refresh(good)
        assert (state_of(bad), state_of(good)) == ("cut", "ok")

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        ("place", "row"),
        [
            ({}, {"hours": 25}),
            ({}, {"hours": -0.01}),
            ({}, {"hours": 1, "event": "test"}),
            ({}, {"hours": 1, "status": "failed"}),
            ({"active": False}, {"hours": 1}),
            ({"type": "email", "url": "", "email_to": "a@example.invalid"}, {"hours": 1}),
        ],
        ids=["older than a day", "this process's own", "a test", "not cut off", "switched off", "an email"],
    )
    async def test_what_is_left_alone(self, db, place, row):
        _delivery(db, _integration(db, **place), **{"status": "pending", **row})
        await self._start(db)

    @pytest.mark.asyncio
    async def test_the_scheduler_does_it_once_as_it_starts(self):
        class Stop(Exception):
            pass

        with (
            patch.object(scheduler, "resend_cut", AsyncMock(side_effect=RuntimeError("no database"))) as resend,
            patch.object(scheduler, "_run_tick", AsyncMock()) as tick,
            patch.object(scheduler.asyncio, "sleep", AsyncMock(side_effect=[None, None, Stop])),
            pytest.raises(Stop),
        ):
            await scheduler.due_date_reminder_loop()
        assert (resend.await_count, tick.await_count) == (1, 2)


class TestATestIsNotANotification:
    """ADR-0190: a test is logged so its answer can be looked up, and counts for nothing."""

    def test_it_has_no_part_in_how_a_place_stands(self, db):
        place = _integration(db)
        arrived = _delivery(db, place, hours=5)
        _delivery(db, place, hours=1, status="dead", event="test", error="HTTP 404", status_code=404)
        _delivery(db, place, hours=2, status="success", event="test")
        got = delivery_admin.summary(db)["places"][0]
        assert [x["id"] for x in got["sent"]] == [arrived.id]
        assert got["tests"] == 2
        # Nothing but the test went wrong, so there is nothing to say about a refusal.
        assert (got["code"], got["said"]) == (None, None)

    def test_a_place_only_ever_tested_has_sent_nothing(self, db):
        place = _integration(db)
        _delivery(db, place, hours=1, status="dead", event="test")
        got = delivery_admin.summary(db)["places"][0]
        assert (got["sent"], got["tests"], got["since"]) == ([], 1, None)

    def test_it_is_not_in_the_numbers_either(self, db):
        place = _integration(db)
        _delivery(db, place, hours=5)
        _delivery(db, place, hours=1, status="dead", event="test")
        got = delivery_admin.health(db, place.id)
        assert (got["total_deliveries"], got["dead"], got["success_rate"]) == (1, 0, 100.0)

    @pytest.mark.asyncio
    async def test_one_that_fails_is_given_up_at_once(self, db):
        from app.services.notifier import fire_test_notification

        place = _integration(db)
        made = _target(503)
        try:
            got = await fire_test_notification(place, db=db)
        finally:
            made.stop()
        row = db.query(WebhookDelivery).one()
        assert got["success"] is False
        assert (row.event, row.status, row.next_retry_at) == ("test", "dead", None)

    @pytest.mark.asyncio
    async def test_sending_the_misses_again_leaves_it_alone(self, db):
        place = _integration(db)
        missed = _delivery(db, place, hours=3, status="dead")
        test = _delivery(db, place, hours=1, status="dead", event="test")
        made = _target(200)
        try:
            got = await delivery_admin.retry_all(db, place.id)
        finally:
            made.stop()
        db.refresh(missed), db.refresh(test)
        assert (got["retried"], got["remaining"]) == (1, 0)
        assert (missed.status, test.status) == ("success", "dead")

    @pytest.mark.asyncio
    async def test_the_scheduler_does_not_send_an_old_one_again(self, db):
        from app.services.scheduler import _retry_failed_webhooks

        row = _delivery(db, _integration(db), status="failed", event="test", next_retry_at=NOW - timedelta(hours=1))
        with patch("app.services.scheduler.retry_delivery", new=AsyncMock()) as again:
            await _retry_failed_webhooks(db)
        again.assert_not_called()
        db.refresh(row)
        assert row.status == "failed"

    @pytest.mark.asyncio
    async def test_it_can_still_be_sent_again_by_hand(self, db):
        row = _delivery(db, _integration(db), status="dead", event="test")
        made = _target(200)
        try:
            got = await delivery_admin.retry(db, row.id)
        finally:
            made.stop()
        assert got.status == "success"

    def test_an_old_one_left_waiting_reads_as_given_up(self, db):
        row = _delivery(db, _integration(db), status="failed", event="test", next_retry_at=NOW + timedelta(hours=1))
        assert state_of(row) == "gave"

    def test_a_rule_cannot_fire_an_event_by_that_name(self, client, db):
        rule = {"name": "r", "trigger": "node.created", "actions": [{"type": "fire_event", "value": "test"}]}
        refused = client.post("/api/workflow-rules", json=rule)
        assert refused.status_code == 422 and "test notification" in refused.json()["detail"]
        rule["actions"][0]["value"] = "deploy.wanted"
        made = client.post("/api/workflow-rules", json=rule)
        assert made.status_code == 201
        again = client.patch(
            f"/api/workflow-rules/{made.json()['id']}", json={"actions": [{"type": "fire_event", "value": " test "}]}
        )
        assert again.status_code == 422

    def test_one_saved_before_the_rule_offers_nothing_to_subscribe_to(self, db):
        from app.models import WorkflowRule
        from app.services.event_catalog import custom_events

        for value in ("test", "deploy.wanted"):
            db.add(WorkflowRule(name=value, trigger="node.created", actions=[{"type": "fire_event", "value": value}]))
        db.commit()
        assert custom_events(db) == ["deploy.wanted"]


class TestATestSaysWhy:
    """A failed test names its reason as the delivery log does, so a page has a sentence for it."""

    @staticmethod
    def _answers(code=None, text="", raises=None):
        client = AsyncMock()
        if raises is not None:
            client.post = AsyncMock(side_effect=raises)
        else:
            client.post = AsyncMock(return_value=MagicMock(status_code=code, text=text, is_success=code < 300))
        made = patch("app.services.notifier.httpx.AsyncClient")
        mock = made.start()
        mock.return_value.__aenter__ = AsyncMock(return_value=client)
        mock.return_value.__aexit__ = AsyncMock(return_value=False)
        return made

    CASES = [
        ({"code": 401}, "key", 401),
        ({"code": 404}, "gone", 404),
        ({"code": 503}, "down", 503),
        ({"raises": httpx.ConnectError("[Errno -2] Name or service not known")}, "lost", None),
        ({"raises": httpx.ReadTimeout("")}, "slow", None),
    ]

    @pytest.mark.asyncio
    @pytest.mark.parametrize("answer,why,code", CASES)
    async def test_the_reason_is_one_of_the_logs_own(self, db, answer, why, code):
        from app.services.notifier import fire_test_notification

        place = _integration(db)
        made = self._answers(**answer)
        try:
            got = await fire_test_notification(place, db=db)
        finally:
            made.stop()
        assert (got["success"], got["why"], got["status_code"]) == (False, why, code)
        # The same word the log gives the row the test left.
        row = delivery_admin.list_deliveries(db, integration_id=place.id)[0]
        assert row.why == why
        assert "said" not in got

    @pytest.mark.asyncio
    async def test_what_the_target_said_comes_with_it(self, db):
        from app.services.notifier import fire_test_notification

        place = _integration(db)
        made = self._answers(400, '{"error": "invalid_payload"}')
        try:
            got = await fire_test_notification(place, db=db)
        finally:
            made.stop()
        assert (got["why"], got["said"], got["error"]) == ("body", "invalid_payload", "HTTP 400")

    @pytest.mark.asyncio
    async def test_one_that_arrives_has_no_reason(self, db):
        from app.services.notifier import fire_test_notification

        place = _integration(db)
        made = self._answers(204)
        try:
            got = await fire_test_notification(place, db=db)
        finally:
            made.stop()
        assert got == {"success": True, "status_code": 204}
