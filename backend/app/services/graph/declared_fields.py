"""A write is checked against what its type declares (ADR-0175).

``node_types.fields`` has said since ADR-0074 which keys a type holds and, for an
``enum``, which values — and until now only the *editor* read it. The write path took
anything: ``{"status": "blocked"}`` returned 200 on a task and was stored, which
dropped the task out of every count (none of them counts a state it does not know)
and took ``/api/api-keys/agents/summary`` down with a ``KeyError``. ``{"stauts":
"done"}`` returned 200 too, stored ``data.stauts`` and changed nothing. A person
cannot type either into a picker; an agent sending JSON can, and learns nothing from
a 200.

Two rules, registered under ``ANY`` because both read the declaration of whatever
type the write names:

- **An enum field holds one of its options**, for every type, built-in or custom.
  The refusal lists them, because an agent always reads the error (ADR-0078).
- **A task-role node holds only keys it knows**: the node columns, the task fields the
  engine itself reads, and whatever the type declares. Other types keep the free-form
  ``data`` bag the explorer exposes; a task is the shape every count, reminder and
  agent tool reads, and a key none of them reads is a typo until somebody declares it
  (ADR-0132 made declaring one a form on ``/graph-types``).
"""

import difflib

from sqlalchemy.orm import Session

from app.models import NodeType
from app.services import write_invariants
from app.services.errors import Unprocessable
from app.services.graph.core import _TASK_DATA_SCALARS, WRITABLE_COLUMNS, task_type_keys

# Keys a task write may carry that are neither declared fields nor read off ``data`` by
# ``TaskView``: the scheduler's own bookkeeping and the node's timestamps.
_TASK_MACHINERY = frozenset({"reminder_sent_at", "created_at", "updated_at"})


def _declared(db: Session, node_type: str) -> list[dict]:
    row = db.get(NodeType, node_type)
    return list(row.fields or []) if row is not None else []


@write_invariants.register(write_invariants.ANY)
def _enum_fields_hold_a_declared_value(db: Session, node_type: str, fields: dict, node_id: str | None) -> None:
    for spec in _declared(db, node_type):
        options = spec.get("options")
        if spec.get("kind") != "enum" or not options:
            continue
        key = spec.get("key")
        value = fields.get(key)
        if value is None or value in options:
            continue
        raise Unprocessable(
            f"'{value}' is not a {node_type} {key}; use one of: {', '.join(options)}",
        )


@write_invariants.register(write_invariants.ANY)
def _task_writes_name_known_fields(db: Session, node_type: str, fields: dict, node_id: str | None) -> None:
    if node_type not in task_type_keys(db):
        return
    known = set(WRITABLE_COLUMNS) | set(_TASK_DATA_SCALARS) | _TASK_MACHINERY
    known |= {spec.get("key") for spec in _declared(db, node_type)}
    unknown = sorted(k for k in fields if k not in known)
    if not unknown:
        return
    hints = []
    for key in unknown:
        close = difflib.get_close_matches(key, sorted(known), n=1)
        hints.append(f"'{key}' (did you mean '{close[0]}'?)" if close else f"'{key}'")
    raise Unprocessable(
        f"{node_type} has no field {', '.join(hints)}. A {node_type} holds: "
        f"{', '.join(sorted(known - _TASK_MACHINERY))}. To keep another key on it, "
        f"declare it as a field of the type first (/graph-types, or PATCH the node type)."
    )
