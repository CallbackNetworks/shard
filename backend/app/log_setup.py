"""How the backend writes its own errors down (ADR-0182).

The MCP SDK configures logging when its server is built, and what it installs on the
root logger is a ``rich`` handler with ``rich_tracebacks`` on: every logged exception is
drawn as a syntax-highlighted panel per frame. That is pleasant in a terminal and costs
seconds of CPU per exception on a deep ASGI stack, and ``logger.exception`` in the
unhandled-error handler runs on the event loop. So one burst of failures (a full
connection pool is enough) stopped the server answering anything, health check included:
each error took long enough to draw that the next requests timed out and became errors
too.

The traceback is still written, as plain text. Only the drawing is gone.
"""

import logging


def calm_tracebacks() -> int:
    """Turn off highlighted tracebacks on every root handler. Returns how many it changed.

    Called at import and again at startup, because the handler is installed by whoever
    builds the MCP server and that may happen after this module was first read.
    """
    changed = 0
    for handler in logging.getLogger().handlers:
        if getattr(handler, "rich_tracebacks", False):
            handler.rich_tracebacks = False
            changed += 1
    return changed
