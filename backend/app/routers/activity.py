from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ActivityLog, Node
from app.schemas import ActivityLogOut, BulletinOut
from app.services import bulletin

router = APIRouter(prefix="/activity", tags=["activity"])


def _with_node_type(db: Session, entries: list[ActivityLog]) -> list[ActivityLogOut]:
    """Resolve each entry's subject node's current type (ADR-0105).

    Not stored on the row: ``task_id`` (tasks) or ``meta.node_id`` (every other type,
    set by ``_generic_scope`` in graph_dispatch.py) already names the subject, so one
    batched lookup against the live ``nodes`` table is enough — no migration, and a
    type change is reflected instead of frozen at log time.
    """
    ids: set[str] = set()
    for e in entries:
        subject = e.task_id or (e.meta or {}).get("node_id")
        if subject:
            ids.add(subject)
        if e.project_id:
            ids.add(e.project_id)
    types = dict(db.query(Node.id, Node.type).filter(Node.id.in_(ids)).all()) if ids else {}

    out = []
    for e in entries:
        subject = e.task_id or (e.meta or {}).get("node_id")
        kind, name = bulletin.hand(e.actor)
        out.append(
            ActivityLogOut.model_validate(e, from_attributes=True).model_copy(
                update={
                    "hand": kind,
                    "hand_name": name,
                    "node_type": types.get(subject),
                    # Same lookup, other end (ADR-0174): whether the project the row
                    # names still exists. A row about a deleted project used to be a
                    # link to a 404; the history stays, the link does not.
                    "project_live": (e.project_id in types) if e.project_id else None,
                }
            )
        )
    return out


@router.get("/bulletin", response_model=BulletinOut)
def get_bulletin(
    since: datetime | None = Query(None, description="Start here instead of at the owner's last absence"),
    tz_offset: int = Query(0, ge=-840, le=840, description="Minutes east of UTC, for what counts as a day"),
    db: Session = Depends(get_db),
):
    """What happened since the owner was last here, and what of it needs them (ADR-0179)."""
    return bulletin.compute(db, since=since, tz_offset=tz_offset)


@router.get("", response_model=list[ActivityLogOut])
def list_activity(
    project_id: str | None = None,
    actor: str | None = Query(
        default=None, description="Prefix match, e.g. 'api:My Key' also matches 'api:My Key:sub-agent'"
    ),
    limit: int = Query(default=50, le=200),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    query = db.query(ActivityLog)
    if project_id:
        query = query.filter(ActivityLog.project_id == project_id)
    if actor:
        query = query.filter(ActivityLog.actor.like(f"{actor}%"))
    entries = query.order_by(ActivityLog.created_at.desc()).offset(offset).limit(limit).all()
    return _with_node_type(db, entries)
