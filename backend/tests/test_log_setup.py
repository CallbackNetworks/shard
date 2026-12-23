"""An error being written down must not stop the server answering (ADR-0182)."""

import logging
import time

from app import log_setup


class Drawn(logging.Handler):
    """Stands in for the handler the MCP SDK installs: it has the switch that matters."""

    rich_tracebacks = True

    def emit(self, record):
        pass


def test_it_turns_off_drawn_tracebacks_and_says_how_many():
    root = logging.getLogger()
    handler = Drawn()
    root.addHandler(handler)
    try:
        assert log_setup.calm_tracebacks() >= 1
        assert handler.rich_tracebacks is False
        assert log_setup.calm_tracebacks() == 0
    finally:
        root.removeHandler(handler)


def test_no_root_handler_draws_tracebacks_once_the_app_is_up(client):
    # The app has been imported and started by the fixture, MCP's logging setup included.
    assert [h for h in logging.getLogger().handlers if getattr(h, "rich_tracebacks", False)] == []


def test_writing_a_deep_error_down_is_quick(client):
    """The failure this guards: seconds per exception, on the event loop."""

    def deep(n):
        if n == 0:
            raise RuntimeError("pool is full")
        return deep(n - 1)

    log = logging.getLogger("app.main")
    started = time.perf_counter()
    for _ in range(5):
        try:
            deep(60)
        except RuntimeError:
            log.exception("Unhandled error on GET /api/x")
    assert time.perf_counter() - started < 2.0
