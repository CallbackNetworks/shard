"""
External API v1 — What happened since the owner was last here (ADR-0179).
"""

from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ApiKey
from app.routers.external_api.auth import _auth_errors, _get_api_key, _project_ids_in_scope, _require_scope
from app.schemas import BulletinOut
from app.services import bulletin, graph

sub_router = APIRouter()


@sub_router.get(
    "/bulletin",
    summary="What happened since the owner left",
    description="The Activity page's own account, for an agent: `stories` holds one entry per task or "
    "container that something other than the owner touched since they were last here, grouped as "
    "`needs_you` (failed, late, a build nobody could read), `finished`, `open` and `changed`, judged by how "
    "things stand now. `work` says which agent had which task open and when, `events` is the log it is made "
    "from, and `finished` counts tasks closed per day over eight weeks by the owner and by agents. `since` "
    "defaults to the owner's last write before an absence of four hours or more. Requires `read` scope.",
    response_model=BulletinOut,
    responses=_auth_errors,
)
def api_bulletin(
    since: datetime | None = Query(None, description="Start here instead of at the owner's last absence"),
    tz_offset: int = Query(0, ge=-840, le=840, description="Minutes east of UTC, for what counts as a day"),
    db: Session = Depends(get_db),
    api_key: ApiKey = Depends(_get_api_key),
):
    _require_scope(api_key, "read")
    ids = _project_ids_in_scope(db, api_key)
    projects = None if ids is None else [p for pid in ids if (p := graph.get_project(db, pid)) is not None]
    return bulletin.compute(db, since=since, tz_offset=tz_offset, projects=projects)
