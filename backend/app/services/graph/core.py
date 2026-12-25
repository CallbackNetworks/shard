"""Graph core: node/edge CRUD, traversal, provenance (see ADR-0032/0033).

Single place that owns node/edge CRUD and traversal. Callers should go through
these helpers rather than querying ``Node`` / ``Edge`` directly so that cycle
prevention and the "nearest ancestor" rules stay consistent.
"""

import secrets
import uuid
from collections import defaultdict, deque
from datetime import datetime

from sqlalchemy import and_, literal, or_, select
from sqlalchemy.orm import Session

from app.models import Edge, EdgeType, GraphEvent, Node, NodeType

# Node types. Every first-class entity is node-only (ADR-0033 Phase B complete):
# these are the built-in ``node_types`` seed keys, not backing-table markers.
NODE_PROJECT = "project"
NODE_TASK = "task"
NODE_IDENTITY = "identity"
NODE_GOAL = "goal"
NODE_CYCLE = "cycle"
NODE_LABEL = "label"
# A decision record is its own type since ADR-0118. ADR-0004 stored it as a label
# carrying ``data.type="decision"``, which was right while a decision was a tag you
# stuck on a task; it stopped being right the moment a decision needed relations of
# its own, because ADR-0078's endpoint declarations name node *types* — "label ->
# label" is the strongest rule that shape can express, and it constrains nothing.
NODE_DECISION = "decision"

# Edge relationship types (canonical direction: source -> target). What may sit at
# each end is declared on ``edge_types`` and enforced below (ADR-0078).
REL_CONTAINS = "contains"  # parent (container/task) -> child; replaces project_id + parent_id
REL_OWNS = "owns"  # identity -> container it owns (whose work this is, not where it lives)
REL_DEPENDS_ON = "depends_on"  # blocked task -> prerequisite task
REL_LABELED = "labeled"  # task -> label
REL_IN_CYCLE = "in_cycle"  # task -> cycle
REL_SUPERSEDES = "supersedes"  # newer decision -> the decision it replaces
REL_GOVERNS = "governs"  # decision -> the work it decides (task or container)
REL_REQUIRES = "requires"  # decision -> the decision it takes as a premise
REL_CONFLICTS_WITH = "conflicts_with"  # decision <-> decision that contradicts it

# A task is overdue when it is past its due date and still open. "Still open"
# excludes ``failed`` as well as ``done`` (ADR-0089): a failed task is not late,
# it is failed — a different problem, already counted under its own status. Every
# overdue query in the app resolves through this, and the frontend's
# ``utils/overdue.js`` states the same rule for the counts it derives client-side.
CLOSED_STATUSES = ["done", "failed"]


def is_closed(status) -> bool:
    """Whether a status means the work is finished with, for a value in hand.

    ``Node.status`` is nullable and carries no default, so an unset status is a real
    value in the database rather than a theoretical one. It is *open*: nobody said the
    work was done or failed. Python already read it that way — ``None in [...]`` is
    False — and so does the frontend, so this only makes the reading explicit.
    """
    return status in CLOSED_STATUSES


def open_status_clause():
    """SQL criterion for :func:`is_closed` being False, NULL included (ADR-0142).

    ``Node.status.notin_(CLOSED_STATUSES)`` is not that criterion. SQL's three-valued
    logic evaluates ``NULL NOT IN ('done', 'failed')`` to NULL, which is not true, so
    every unset-status row is *dropped* by the filter — while the Python and JavaScript
    forms of the identical rule keep it. That is the one value at which the four
    implementations of "still open" disagreed, and it is not a value the database has
    to be coaxed into holding: production carries ten of them.
    """
    return or_(Node.status.is_(None), Node.status.notin_(CLOSED_STATUSES))


def overdue_clause(now):
    """SQLAlchemy criteria for "this task is overdue", for use in ``.filter(*...)``."""
    return (Node.due_date < now, open_status_clause())


def is_overdue(task, now):
    """The same rule for a loaded object, where a query is not what is at hand.

    Naive/aware datetimes are normalised because rows written before the app
    stored timezones come back naive and would raise on comparison.
    """
    due = getattr(task, "due_date", None)
    if due is None or is_closed(task.status):
        return False
    return due.replace(tzinfo=None) < now.replace(tzinfo=None)


# Widest ``IN (...)`` batch a level-at-a-time traversal will build. Well under every
# supported driver's bind-parameter ceiling (SQLite's historical 999 included).
_IN_CHUNK = 500


# A container's status has one rule (ADR-0075). The ``status`` column is optional — the
# generic node write surface (``POST /api/v1/nodes``) has no reason to invent one — so a
# container row can carry NULL, and every view reads that as "active". A filter comparing
# the column directly does not, which is how ``/api/v1/projects`` could list a project
# that ``/api/v1/agent-context`` reported did not exist. Read the default and filter for
# it through this pair, never by hand.
CONTAINER_DEFAULT_STATUS = "active"


def container_status(node: Node) -> str:
    """The status a container presents: its column, or the default when unset."""
    return node.status or CONTAINER_DEFAULT_STATUS


def container_status_filter(status: str):
    """Criterion matching ``status`` the way :func:`container_status` reads it."""
    if status == CONTAINER_DEFAULT_STATUS:
        return or_(Node.status == status, Node.status.is_(None))
    return Node.status == status


# --- Capability roles (registry-driven; ADR-0033 A5, ADR-0040) ---------------

# Role vocabulary carried by ``node_types.roles`` (ADR-0040). Nouns, no ``-like``.
ROLE_CONTAINER = "container"  # plays the project/container role
ROLE_TASK = "task"  # plays the task/subtask role
ROLE_SHAREABLE = "shareable"  # can mint a public share facade
ROLE_SUBSCRIBABLE = "subscribable"  # can expose an iCal feed

# The whole role vocabulary, in the order it is offered to a user. Closed: a role is a
# capability the code implements, not user-defined data like a node type, so a name
# outside this tuple is a typo — and a ``has_role`` condition carrying one matches
# nothing and says nothing about why (ADR-0056).
ROLES = (ROLE_CONTAINER, ROLE_TASK, ROLE_SHAREABLE, ROLE_SUBSCRIBABLE)


def has_role(db: Session, type_key: str, role: str) -> bool:
    """Whether the node type ``type_key`` carries ``role`` (ADR-0040).

    The single read helper replacing the scattered ``is_*`` boolean reads; the
    ``*_type_keys`` sets below are its batch form for query filtering.
    """
    nt = db.get(NodeType, type_key)
    return nt is not None and role in (nt.roles or [])


def _type_keys_with_role(db: Session, role: str) -> set[str]:
    """Keys of every node type carrying ``role`` (ADR-0040).

    Filters in Python over the (tiny) node-type registry so the ``roles`` JSON set
    needs no dialect-specific array/containment operator.
    """
    return {nt.key for nt in db.query(NodeType).all() if role in (nt.roles or [])}


def container_type_keys(db: Session) -> set[str]:
    """Node-type keys that play the container role (seeded: ``project``).

    A task's "projects" are its container-role ``contains`` parents.
    """
    return _type_keys_with_role(db, ROLE_CONTAINER)


def task_type_keys(db: Session) -> set[str]:
    """Node-type keys that play the task/item role (seeded: ``task``)."""
    return _type_keys_with_role(db, ROLE_TASK)


def task_type_filter(db: Session):
    """SQL criterion for "this node is a task", including task-like custom types.

    ``Node.type == NODE_TASK`` is the literal built-in only. A custom type that
    declares the task role is a first-class task everywhere else (ADR-0033,
    ADR-0035), so a count written against the literal silently omits it — which
    is why the analytics page reported fewer overdue tasks than the dashboard
    even once both agreed on what "overdue" means (ADR-0089).
    """
    return Node.type.in_(sorted(task_type_keys(db)))


def shareable_type_keys(db: Session) -> set[str]:
    """Node-type keys that may mint a public share facade (seeded: identity, project).

    Callers gate share endpoints by capability instead of hardcoding identity/project.
    """
    return _type_keys_with_role(db, ROLE_SHAREABLE)


def subscribable_type_keys(db: Session) -> set[str]:
    """Node-type keys that may expose an iCal feed (seeded: identity, project)."""
    return _type_keys_with_role(db, ROLE_SUBSCRIBABLE)


def node_is_shareable(db: Session, node: Node) -> bool:
    """Whether ``node``'s type carries the shareable capability (ADR-0039)."""
    return node.type in shareable_type_keys(db)


def node_is_subscribable(db: Session, node: Node) -> bool:
    """Whether ``node``'s type carries the subscribable (iCal) capability (ADR-0039)."""
    return node.type in subscribable_type_keys(db)


def _find_node_by_token(db: Session, token: str, type_keys: set[str], data_key: str = "share_token") -> Node | None:
    """Scan nodes of ``type_keys`` for a ``data[data_key]`` match.

    Python-side scan because the token lives in the JSON ``data`` bag (no indexed
    column); node counts are small at personal-tool scale.
    """
    if not token or not type_keys:
        return None
    for node in db.query(Node).filter(Node.type.in_(type_keys)).all():
        if (node.data or {}).get(data_key) == token:
            return node
    return None


def find_node_by_share_token(db: Session, token: str) -> Node | None:
    """Locate any shareable node by its ``share_token`` (ADR-0039).

    Generalizes ``find_identity_by_share_token``/``find_project_by_share_token``
    across every ``is_shareable`` type. Returns the raw ``Node`` so the caller
    can serialize per type.
    """
    return _find_node_by_token(db, token, shareable_type_keys(db))


def find_subscribable_node_by_share_token(db: Session, token: str) -> Node | None:
    """Locate any ``is_subscribable`` node by its ``share_token`` (ADR-0039)."""
    return _find_node_by_token(db, token, subscribable_type_keys(db))


def webhookable_type_keys(db: Session) -> set[str]:
    """Node-type keys that may receive an inbound CI/CD callback.

    Task role: a build outcome drives the task's status (the original behaviour).
    Container role: a project has no build-outcome semantics, so its callback only
    logs the event — see ``webhook_callback``'s role branch.
    """
    return task_type_keys(db) | container_type_keys(db)


def find_node_by_callback_token(db: Session, token: str) -> Node | None:
    """Locate any task- or container-role node by its ``callback_token``.

    Returns the raw ``Node`` (not a ``TaskView``) so the caller can branch on
    ``node.type``'s role before deciding whether a build outcome applies.
    """
    return _find_node_by_token(db, token, webhookable_type_keys(db), data_key="callback_token")


# --- Shared JSON datetime helpers --------------------------------------------


def _iso(value):
    return value.isoformat() if isinstance(value, datetime) else value


def _parse_dt(value):
    if value is None or isinstance(value, datetime):
        return value
    try:
        return datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None


# --- Task data surface (shared with user-defined task-like types, ADR-0035) ---

_TASK_DATA_SCALARS = (
    "description",
    "callback_token",
    "webhook_secret",
    "assignee",
    "assigned_agent_key_id",
    "time_estimate",
    "time_spent",
    "progress_pct",
    "agent_notes",
    "external_provider",
    "external_id",
    "external_url",
    "external_repo",
)


def _apply_task_data_defaults(data: dict) -> dict:
    """Seed a task node's ``data`` with the full scalar surface + webhook credentials.

    Shared by ``create_task`` (built-in tasks) and ``create_node`` (user-defined
    task-like types, ADR-0035) so both produce nodes that satisfy ``TaskOut``.

    Both credentials are seeded, not just the token: the callback endpoint is
    unauthenticated by design, so the signature is the only thing standing between a
    leaked URL and a write. A secret that has to be switched on is a secret nobody
    switches on, and the callback refuses unsigned requests now (ADR-0060), so a task
    without one could not receive callbacks at all.
    """
    for key in _TASK_DATA_SCALARS:
        data.setdefault(key, None)
    if not data.get("callback_token"):
        data["callback_token"] = str(uuid.uuid4())
    if not data.get("webhook_secret"):
        data["webhook_secret"] = new_webhook_secret()
    return data


def new_webhook_secret() -> str:
    """A signing key for inbound CI callbacks.

    Hex rather than URL-safe base64: it is pasted into CI provider settings by hand and
    ends up in shell one-liners, so it should survive being quoted, logged and copied.
    """
    return secrets.token_hex(32)


# --- Provenance (audit trail) ------------------------------------------------


def _log_event(
    db: Session,
    event: str,
    *,
    node_id: str | None = None,
    source_id: str | None = None,
    target_id: str | None = None,
    rel_type: str | None = None,
    actor: str | None = None,
    data: dict | None = None,
) -> None:
    """Append a provenance event (ADR-0033). Append-only; never updated."""
    db.add(
        GraphEvent(
            event=event,
            node_id=node_id,
            source_id=source_id,
            target_id=target_id,
            rel_type=rel_type,
            actor=actor,
            data=data,
        )
    )


# --- Node CRUD ---------------------------------------------------------------


def create_node(
    db: Session, node_type: str, *, id: str | None = None, title: str = "", actor: str | None = None, **fields
) -> Node:
    """Create a node. Unknown keyword fields are folded into ``data``."""
    columns = {"status", "priority", "start_date", "due_date", "position", "is_pinned"}
    col_values = {k: fields.pop(k) for k in list(fields) if k in columns}
    node = Node(type=node_type, title=title, data=fields or None, **col_values)
    if id is not None:
        node.id = id
    # A user-defined task-like type is a first-class task (ADR-0035): give its nodes
    # the full task ``data`` surface (callback_token + scalar slots) so they load as
    # TaskViews and enrich exactly like built-in tasks.
    if node_type in task_type_keys(db):
        node.data = _apply_task_data_defaults(dict(node.data or {}))
    # Any shareable-role type gets a share_token seeded at creation (ADR-0041 B), so a
    # node written through the generic surface is immediately shareable — no per-type
    # create code. An explicit token in ``fields`` wins (setdefault).
    if node_type in shareable_type_keys(db):
        data = dict(node.data or {})
        data.setdefault("share_token", str(uuid.uuid4()))
        node.data = data
    db.add(node)
    db.flush()
    _log_event(db, "node_created", node_id=node.id, actor=actor, data={"type": node_type})
    return node


def get_node(db: Session, node_id: str) -> Node | None:
    return db.get(Node, node_id)


def ensure_node(db: Session, node_id: str, node_type: str, *, title: str = "") -> Node:
    """Return the node with this id, creating a minimal one if it does not exist.

    Used when linking entities whose node was not yet mirrored into the graph
    (e.g. rows created after the initial backfill, before the write path is cut
    over in a later phase).
    """
    node = db.get(Node, node_id)
    if node is None:
        node = create_node(db, node_type, id=node_id, title=title)
    return node


# The node fields that are real columns rather than keys in ``data``. Named once so a
# type's field declaration can say "this one is a column" and be checked against the
# same list the write below routes by (ADR-0074) — otherwise a declared column the
# writer does not recognise would land silently in ``data`` under the same name.
WRITABLE_COLUMNS = frozenset({"title", "status", "priority", "start_date", "due_date", "position", "is_pinned"})


def update_node(db: Session, node_id: str, **fields) -> Node | None:
    node = db.get(Node, node_id)
    if node is None:
        return None
    columns = WRITABLE_COLUMNS
    data = dict(node.data or {})
    for key, value in fields.items():
        if key in columns:
            setattr(node, key, value)
        else:
            data[key] = value
    node.data = data or None
    db.flush()
    return node


def delete_node(db: Session, node_id: str, *, actor: str | None = None) -> bool:
    """Delete a node, every edge touching it, and every row that belongs to it."""
    # Deferred: node_teardown imports the peripheral models, which this layer otherwise
    # knows nothing about — it is the graph primitive, not the schema.
    from app.services.node_teardown import purge_side_rows

    node = db.get(Node, node_id)
    if node is None:
        return False
    node_type = node.type
    # Here rather than in each caller (ADR-0131): the task delete had a hand-written list
    # of five tables and every other type had none, so deleting a container stranded
    # everything filed under it.
    purge_side_rows(db, node_id)
    db.query(Edge).filter((Edge.source_id == node_id) | (Edge.target_id == node_id)).delete(synchronize_session=False)
    db.delete(node)
    db.flush()
    _log_event(db, "node_deleted", node_id=node_id, actor=actor, data={"type": node_type})
    return True


# --- Edge endpoint rules (ADR-0078) ------------------------------------------


def _endpoint_allowed(db: Session, allow: dict | None, type_key: str) -> bool:
    """Does ``type_key`` satisfy an ``{"types": [...], "roles": [...]}`` allow-list?

    ``None`` (or a spec with neither key populated) means unconstrained. The two
    keys are alternatives, not both required: naming ``roles`` is what lets a
    user-defined type join a relation without touching the seed (ADR-0078).
    """
    if not allow:
        return True
    types, roles = allow.get("types") or [], allow.get("roles") or []
    if not types and not roles:
        return True
    return type_key in types or any(has_role(db, type_key, role) for role in roles)


def _declares_roles(db: Session, type_key: str) -> bool:
    """Whether a node type has said what shape it is (ADR-0078)."""
    nt = db.get(NodeType, type_key)
    return nt is not None and bool(nt.roles)


def _accepts_endpoints(db: Session, et: EdgeType, source_type: str, target_type: str) -> bool:
    """Whether relation ``et`` would accept a ``source_type -> target_type`` edge.

    The containment rule below is a safety net over an otherwise unconstrained
    relation, so it binds a type only once that type has *declared* a shape: identity
    says ``shareable``/``subscribable`` and never ``container``, so it cannot be a
    containment parent, while a user's undeclared type stays generic scaffolding and
    may nest freely (ADR-0033's free-form graph, which the node explorer exposes).
    The explicit allow-lists are declarations rather than safety nets and stay strict.
    """
    if (
        et.is_containment
        and _declares_roles(db, source_type)
        and not (has_role(db, source_type, ROLE_CONTAINER) or has_role(db, source_type, ROLE_TASK))
    ):
        return False
    return _endpoint_allowed(db, et.allowed_source, source_type) and _endpoint_allowed(
        db, et.allowed_target, target_type
    )


def unfiled_node_ids(db: Session) -> select:
    """Nodes that are genuinely loose in the graph (ADR-0150).

    "No incoming containment edge" is not the same question, and answering it instead is
    what made the Unfiled page an inbox that could never be emptied: the top of a
    hierarchy has no parent *by definition*, so an organization holding twenty-one
    projects sat in the inbox permanently under a hint reading "link it into the graph"
    — advice that, followed, files a root under something else.

    A root is a node nothing contains that nevertheless *contains something*. Loose is
    both: nothing above it and nothing below it. That distinction needs no type or role,
    which is why it holds for a custom layer nobody has told the app about.

    "Below it" spans both of ADR-0078's axes, not just containment (ADR-0153). The first
    version asked about ``is_containment`` alone, and production's own hierarchy is built
    the other way: identities own their projects rather than containing them. So every
    identity in the database landed back in the inbox — one of them owning twenty-one
    projects — under the same hint about linking it into the graph, which is the exact
    failure quoted above, surviving one relation over. Only the *outgoing* direction
    counts: being owned is whose you are, not where you live, so a project somebody owns
    and nobody filed is still loose, which is most of what this filter is for.
    """
    containment = select(EdgeType.key).where(EdgeType.is_containment.is_(True))
    contained = select(Edge.target_id).where(Edge.rel_type.in_(containment))
    parents = select(Edge.source_id).where(Edge.rel_type.in_(containment.union(select(literal(REL_OWNS)))))
    return select(Node.id).where(Node.id.not_in(contained), Node.id.not_in(parents))


def edge_counts(db: Session, node_ids: list[str]) -> dict[str, int]:
    """How many edges each of these nodes has, either direction. Batched by id.

    The same reason ancestry is batched (ADR-0094): the caller is always a list. A
    listing that wants to say "this one is connected to nothing" would otherwise ask
    once per row, which is how a page ends up not asking at all — and "is it wired into
    anything" is the question the data page exists to answer, with ``unfiled`` only its
    extreme case (nothing above *and* nothing below).
    """
    if not node_ids:
        return {}
    counts = dict.fromkeys(node_ids, 0)
    wanted = set(node_ids)
    rows = db.query(Edge.source_id, Edge.target_id).filter(
        or_(Edge.source_id.in_(node_ids), Edge.target_id.in_(node_ids))
    )
    for source_id, target_id in rows:
        if source_id in wanted:
            counts[source_id] += 1
        if target_id in wanted:
            counts[target_id] += 1
    return counts


def relation_accepts(db: Session, rel_type: str, source_type: str, target_type: str) -> bool:
    """Would ``rel_type`` accept a ``source_type -> target_type`` edge?

    The public form of the predicate ``add_edge`` enforces. It exists so a *picker*
    can be built from the same rule the write path applies rather than from a second
    copy in the client: ADR-0056's lesson is that a vocabulary served once and
    re-derived somewhere else drifts into offering values the engine rejects, and
    until ADR-0150 the relation picker was exactly that — every relation offered on
    every node, most of them a guaranteed 400.
    """
    et = db.get(EdgeType, rel_type)
    return et is None or _accepts_endpoints(db, et, source_type, target_type)


def _suggest_relations(db: Session, source_type: str, target_type: str, exclude: str) -> list[str]:
    """Relations that *would* accept this pair of endpoints, for the error message.

    The whole point of the check is that a caller who guessed wrong learns the right
    answer from the refusal — an agent always reads the error, not always the docs.
    """
    return [
        et.key
        for et in db.query(EdgeType).order_by(EdgeType.key).all()
        if et.key != exclude and _accepts_endpoints(db, et, source_type, target_type)
    ]


def check_edge_endpoints(db: Session, source: Node, target: Node, rel_type: str) -> None:
    """Raise ``ValueError`` unless ``rel_type`` accepts these endpoint types (ADR-0078).

    Enforced here rather than in the routers so internal writes, ``/api/nodes`` and
    ``/api/v1/nodes`` are all covered by one rule — both routers already turn a
    ``ValueError`` from this module into a 400.
    """
    et = db.get(EdgeType, rel_type)
    if et is None or _accepts_endpoints(db, et, source.type, target.type):
        return
    reason = (
        f"a {rel_type} source must be a container or a task"
        if et.is_containment
        else f"'{rel_type}' does not accept these endpoint types"
    )
    detail = f"{source.type} -> {target.type} is not valid for '{rel_type}' ({reason})"
    # A reversed edge is the commonest wrong guess, and the right answer then is the
    # same relation the other way round — not another relation that happens to accept
    # this direction. `task governs decision` used to be told "use 'contains'", which
    # files the decision inside the task.
    if _accepts_endpoints(db, et, target.type, source.type):
        raise ValueError(
            f"{detail}; reverse it: '{rel_type}' points {target.type} -> {source.type}, "
            f"so create it from {target.id} with target_id={source.id}"
        )
    alternatives = _suggest_relations(db, source.type, target.type, rel_type)
    if alternatives:
        detail += "; use " + " or ".join(f"'{k}'" for k in alternatives) + " instead"
    raise ValueError(detail)


# --- Edge CRUD ---------------------------------------------------------------


def is_symmetric_rel(db: Session, rel_type: str) -> bool:
    """Does this relation mean the same thing read from either end (ADR-0127)?

    ``edge_types.is_symmetric`` has existed since ADR-0033 and, until ``conflicts_with``,
    nothing read it: it was declared, exposed on both API doors and frozen on built-ins
    while deciding no behaviour at all. A flag in that state is the silent-empty-set trap
    ADR-0056 is about — it looks like a setting and is a comment.
    """
    et = db.get(EdgeType, rel_type)
    return bool(et is not None and et.is_symmetric)


def add_edge(
    db: Session,
    source_id: str,
    target_id: str,
    rel_type: str,
    *,
    position: int = 0,
    data: dict | None = None,
    actor: str | None = None,
) -> Edge:
    """Create an edge if it does not already exist; otherwise return the existing one.

    For ``contains`` and ``depends_on`` edges this guards against introducing a cycle, and every
    relation's declared endpoint types are enforced (ADR-0078). For a *symmetric*
    relation the reverse edge already **is** this edge, so writing it from the other side
    returns the existing row rather than storing the same claim twice (ADR-0127).
    """
    if rel_type == REL_CONTAINS and detect_cycle(db, source_id, target_id):
        raise ValueError(f"adding contains edge {source_id} -> {target_id} would create a cycle")
    source, target = db.get(Node, source_id), db.get(Node, target_id)
    if source is not None and target is not None:
        check_edge_endpoints(db, source, target, rel_type)
    pairs = [(source_id, target_id)]
    if is_symmetric_rel(db, rel_type):
        pairs.append((target_id, source_id))
    existing = (
        db.execute(
            select(Edge).where(
                or_(*[and_(Edge.source_id == a, Edge.target_id == b) for a, b in pairs]),
                Edge.rel_type == rel_type,
            )
        )
        .scalars()
        .first()
    )
    if existing is not None:
        return existing
    # After the lookup: an edge inside a ring stored before this guard can still be re-added
    # as the no-op it always was.
    if rel_type == REL_DEPENDS_ON and waits_on(db, target_id, source_id):
        raise ValueError(f"{target_id} already waits on {source_id}: the two would wait on each other")
    edge = Edge(source_id=source_id, target_id=target_id, rel_type=rel_type, position=position, data=data)
    db.add(edge)
    db.flush()
    _log_event(db, "edge_added", source_id=source_id, target_id=target_id, rel_type=rel_type, actor=actor)
    return edge


def remove_edges(db: Session, *, source_id: str | None = None, target_id: str | None = None, rel_type: str) -> int:
    """Delete every edge of ``rel_type`` matching the given endpoint(s).

    Used to clear all relationships of a kind for an endpoint in one shot (e.g.
    replacing a goal's linked projects).
    """
    q = db.query(Edge).filter(Edge.rel_type == rel_type)
    if source_id is not None:
        q = q.filter(Edge.source_id == source_id)
    if target_id is not None:
        q = q.filter(Edge.target_id == target_id)
    deleted = q.delete(synchronize_session=False)
    db.flush()
    return deleted


def remove_edge(db: Session, source_id: str, target_id: str, rel_type: str, *, actor: str | None = None) -> bool:
    """Drop one edge. A symmetric relation is dropped from either end (ADR-0127): the
    row's stored direction is an implementation detail, so a caller that asked to remove
    a conflict and got ``False`` because it named the ends the other way round would be
    looking at a relation the UI still draws."""
    pairs = [(source_id, target_id)]
    if is_symmetric_rel(db, rel_type):
        pairs.append((target_id, source_id))
    deleted = (
        db.query(Edge)
        .filter(
            or_(*[and_(Edge.source_id == a, Edge.target_id == b) for a, b in pairs]),
            Edge.rel_type == rel_type,
        )
        .delete(synchronize_session=False)
    )
    db.flush()
    if deleted:
        _log_event(db, "edge_removed", source_id=source_id, target_id=target_id, rel_type=rel_type, actor=actor)
    return bool(deleted)


# --- Traversal ---------------------------------------------------------------


def neighbors(db: Session, node_id: str, rel_type: str, *, direction: str = "out") -> list[Node]:
    """Return nodes connected to ``node_id`` by ``rel_type``.

    direction "out": nodes this node points at (targets).
    direction "in": nodes pointing at this node (sources).

    Deterministic order: edge ``position``, then ``created_at`` (oldest first).
    """
    if direction == "out":
        stmt = (
            select(Node)
            .join(Edge, Edge.target_id == Node.id)
            .where(Edge.source_id == node_id, Edge.rel_type == rel_type)
            .order_by(Edge.position, Edge.created_at)
        )
    else:
        stmt = (
            select(Node)
            .join(Edge, Edge.source_id == Node.id)
            .where(Edge.target_id == node_id, Edge.rel_type == rel_type)
            .order_by(Edge.position, Edge.created_at)
        )
    return list(db.execute(stmt).scalars().all())


def children_of(db: Session, node_id: str) -> list[Node]:
    """Direct children via ``contains`` (task's subtasks / project's tasks)."""
    return neighbors(db, node_id, REL_CONTAINS, direction="out")


def parents_of(db: Session, node_id: str) -> list[Node]:
    """Direct parents via ``contains``. May be more than one (multi-membership)."""
    return neighbors(db, node_id, REL_CONTAINS, direction="in")


def ancestors_of(db: Session, node_id: str) -> list[Node]:
    """All transitive parents via ``contains``, breadth-first, de-duplicated.

    One query per *level*, the same shape as :func:`descendants_of` — this used to
    call :func:`parents_of` once per node, which is fine for one lookup and ruinous
    for a page of them: every v1 access check runs this walk, so a 2000-node
    ``/graph/map`` cost 2000 walks of one query per ancestor. ``IN`` batches stay
    chunked so a wide level cannot hit a driver's bind-parameter limit.

    Order is breadth-first by level; within a level it follows the edge ordering
    ``parents_of`` uses (``position`` then ``created_at``), so a caller reading only
    the first entry — ``ancestry``'s root-first trails, ``nearest_ancestor_of_type``
    — still gets the same answer it did before.
    """
    seen: set[str] = set()
    ordered: list[Node] = []
    frontier: list[str] = [node_id]
    while frontier:
        level: list[Node] = []
        for start in range(0, len(frontier), _IN_CHUNK):
            rows = db.execute(
                select(Node)
                .join(Edge, Edge.source_id == Node.id)
                .where(
                    Edge.rel_type == REL_CONTAINS,
                    Edge.target_id.in_(frontier[start : start + _IN_CHUNK]),
                )
                .order_by(Edge.position, Edge.created_at)
            ).scalars()
            level.extend(rows)
        frontier = []
        for parent in level:
            if parent.id not in seen:
                seen.add(parent.id)
                ordered.append(parent)
                frontier.append(parent.id)
    return ordered


def nearest_ancestor_of_type(db: Session, node_id: str, node_type: str) -> Node | None:
    """Nearest ``contains`` ancestor of the given type (e.g. a task's home project).

    Breadth-first from the node; within a level the deterministic tie-break is
    edge ``position`` then ``created_at`` (already applied by ``parents_of``).
    """
    queue: deque[str] = deque([node_id])
    seen: set[str] = {node_id}
    while queue:
        current = queue.popleft()
        for parent in parents_of(db, current):
            if parent.type == node_type:
                return parent
            if parent.id not in seen:
                seen.add(parent.id)
                queue.append(parent.id)
    return None


def descendants_of(db: Session, node_id: str) -> set[str]:
    """Ids of all transitive children via ``contains``.

    Walks one *level* per query rather than one node per query: a container with
    200 tasks used to cost 200 round trips, which made subtree rollups (ADR-0065)
    too expensive to put on a list endpoint. ``IN`` batches stay chunked so a wide
    level cannot hit a driver's bind-parameter limit.
    """
    seen: set[str] = set()
    frontier: list[str] = [node_id]
    while frontier:
        children: list[str] = []
        for start in range(0, len(frontier), _IN_CHUNK):
            rows = db.execute(
                select(Edge.target_id).where(
                    Edge.rel_type == REL_CONTAINS,
                    Edge.source_id.in_(frontier[start : start + _IN_CHUNK]),
                )
            ).scalars()
            children.extend(rows)
        frontier = [child_id for child_id in dict.fromkeys(children) if child_id not in seen]
        seen.update(frontier)
    return seen


def reachable_project_ids(db: Session, node_id: str) -> set[str]:
    """Project ids reachable from ``node_id`` by following ``contains``/``owns`` edges
    forward, any depth (Focus, ADR-0081).

    A project is a leaf for this walk — its own ``contains`` children are tasks, not
    further owners/containers, so expansion stops there rather than descending into
    them. Level-batched like :func:`descendants_of`.
    """
    seen: set[str] = {node_id}
    frontier: list[str] = [node_id]
    project_ids: set[str] = set()
    while frontier:
        next_frontier: list[str] = []
        for start in range(0, len(frontier), _IN_CHUNK):
            rows = db.execute(
                select(Edge.target_id, Node.type)
                .join(Node, Node.id == Edge.target_id)
                .where(
                    Edge.rel_type.in_((REL_CONTAINS, REL_OWNS)),
                    Edge.source_id.in_(frontier[start : start + _IN_CHUNK]),
                )
            ).all()
            for target_id, target_type in rows:
                if target_type == NODE_PROJECT:
                    project_ids.add(target_id)
                elif target_id not in seen:
                    seen.add(target_id)
                    next_frontier.append(target_id)
        frontier = next_frontier
    return project_ids


def detect_cycle(db: Session, source_id: str, target_id: str) -> bool:
    """Would adding ``contains`` edge source -> target create a cycle?

    True if source == target, or if source is already a descendant of target
    (which would close a loop once target also contains source).
    """
    if source_id == target_id:
        return True
    return source_id in descendants_of(db, target_id)


def waits_on(db: Session, task_id: str, other_id: str) -> bool:
    """Does ``task_id`` wait on ``other_id``, directly or through other tasks?

    True for a task and itself. ``add_edge`` asks this before writing a ``depends_on``
    edge, so a ring of tasks each waiting on the next cannot be stored: none of them
    could ever start, and every reader of the relation would have to cut the ring.
    """
    seen, frontier = {task_id}, [task_id]
    while frontier:
        if other_id in seen:
            return True
        rows = db.execute(
            select(Edge.target_id).where(Edge.source_id.in_(frontier), Edge.rel_type == REL_DEPENDS_ON)
        ).scalars()
        frontier = [t for t in set(rows) if t not in seen]
        seen.update(frontier)
    return other_id in seen


def prerequisite_ids(db: Session, task_id: str) -> list[str]:
    """Tasks that block ``task_id`` (blocked_by) — targets of its depends_on edges."""
    rows = db.execute(
        select(Edge.target_id).where(Edge.source_id == task_id, Edge.rel_type == REL_DEPENDS_ON)
    ).scalars()
    return list(rows)


def dependent_ids(db: Session, task_id: str) -> list[str]:
    """Tasks that ``task_id`` blocks (blocking) — sources of depends_on edges pointing at it."""
    rows = db.execute(
        select(Edge.source_id).where(Edge.target_id == task_id, Edge.rel_type == REL_DEPENDS_ON)
    ).scalars()
    return list(rows)


def dependency_maps(db: Session, task_ids) -> tuple[dict[str, list[str]], dict[str, list[str]]]:
    """Batch-load dependency edges for many tasks in one query (avoids N+1).

    Returns ``(blocked_by, blocking)`` where ``blocked_by[t]`` are the tasks that
    must complete before ``t``, and ``blocking[t]`` are the tasks waiting on ``t``.
    """
    ids = set(task_ids)
    blocked_by: dict[str, list[str]] = defaultdict(list)
    blocking: dict[str, list[str]] = defaultdict(list)
    if not ids:
        return blocked_by, blocking
    edges = db.execute(
        select(Edge.source_id, Edge.target_id).where(
            Edge.rel_type == REL_DEPENDS_ON,
            or_(Edge.source_id.in_(ids), Edge.target_id.in_(ids)),
        )
    ).all()
    for source_id, target_id in edges:
        if source_id in ids:
            blocked_by[source_id].append(target_id)
        if target_id in ids:
            blocking[target_id].append(source_id)
    return blocked_by, blocking


def project_container_map(db: Session, node_ids) -> dict[str, str]:
    """Batch-resolve each node's containing project id via ``contains`` edges.

    Shared by the node-only project-scoped entities (label, cycle, ...) whose
    project membership is a ``contains`` edge from a container-role node.
    """
    ids = set(node_ids)
    result: dict[str, str] = {}
    if not ids:
        return result
    container_keys = container_type_keys(db)
    rows = db.execute(
        select(Edge.target_id, Edge.source_id)
        .join(Node, Node.id == Edge.source_id)
        .where(Edge.rel_type == REL_CONTAINS, Edge.target_id.in_(ids), Node.type.in_(container_keys))
    ).all()
    for target_id, source_id in rows:
        result.setdefault(target_id, source_id)
    return result
