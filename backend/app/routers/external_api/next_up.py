"""
External API v1 — What to do next (ADR-0175).
"""

from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ApiKey
from app.routers.external_api.auth import _auth_errors, _get_api_key, _projects_in_scope, _require_scope
from app.services import next_up
from app.services.errors import NotFound

sub_router = APIRouter()


class SubtaskTally(BaseModel):
    total: int
    open: int
    late: int
    failed: int


class NextUpItem(BaseModel):
    reason: Literal["overdue", "failed", "due_soon", "in_progress", "high"]
    id: str
    title: str
    status: str
    priority: str
    due_date: str | None = None
    reason_date: str | None = None
    subtasks: SubtaskTally
    project_id: str
    project_name: str


class NextUpOut(BaseModel):
    metrics: dict[str, int]
    by_reason: dict[str, int]
    ranked_total: int
    items: list[NextUpItem]
    generated_at: str


@sub_router.get(
    "/next-up",
    summary="What to do next",
    description="The Overview's ranking, for an agent: every open top-level task in an active project "
    "gets at most one reason — `overdue` → `failed` → `due_soon` (within 7 days) → `in_progress` → `high` priority, "
    "first match wins. A task stands for its subtasks: a late subtask makes its parent late, `subtasks` says "
    "how many of them are, and `reason_date` is the date the lateness is read off. `items` is the top "
    "`limit` with a per-reason quota (overdue 3, failed 2, due_soon 2, in_progress 1, high 1; unused slots return in rank order) so failed work is not buried under old "
    "overdue work; `limit=0` returns every ranked task without quotas. `metrics` are the Overview's four "
    "numbers plus `open` and `in_progress`, over the same task set. Requires `read` scope.",
    response_model=NextUpOut,
    responses=_auth_errors,
)
def api_next_up(
    project_id: str | None = Query(None, description="Narrow to one project"),
    limit: int = Query(next_up.DEFAULT_LIMIT, ge=0, le=500),
    db: Session = Depends(get_db),
    api_key: ApiKey = Depends(_get_api_key),
):
    _require_scope(api_key, "read")
    projects = _projects_in_scope(db, api_key, status="active")
    if project_id is not None:
        projects = [p for p in projects if p.id == project_id]
        if not projects:
            raise NotFound("No active project with that id in this key's scope")
    result = next_up.compute(db, projects, limit=limit or None)
    for item in result["items"]:
        for key in ("due_date", "reason_date"):
            item[key] = item[key].isoformat() if item[key] else None
    result["generated_at"] = result["generated_at"].isoformat()
    return result
