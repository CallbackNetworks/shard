"""
External API v1 — Goals and whether they will land (ADR-0181).
"""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ApiKey
from app.routers.external_api.auth import _auth_errors, _get_api_key, _require_scope
from app.schemas import GoalOut
from app.services import goal_outlook, graph

sub_router = APIRouter()


@sub_router.get(
    "/goals",
    summary="Goals, and whether each will land by its date",
    description="The Goals page's own account, for an agent. Every goal comes with its subtree rollup "
    "(`total_tasks`, `done_tasks`, top-level tasks only) and an `outlook`: `state` is `empty` (nothing "
    "attached), `ready` (everything done, not closed), `still` (nothing finished lately), `nodate`, "
    "`late` (past its date), `slip` (will miss it), `close` (too close to call) or `course` for an open "
    "goal, and `reached` / `dropped` for a closed one. The forecast is arithmetic you can check: `recent` "
    "tasks were finished over the last `weeks`, `left` remain, which lands at `lands_at`, between "
    "`lands_from` and `lands_to`; `rough` means fewer than six finished tasks stand behind it. `climb` is "
    'how many were done by when. A goal is written through `/nodes` like any node (`type` "goal", status '
    "`active` / `completed` / `cancelled`, the date in `due_date`), and work is attached with a `contains` "
    "edge from the goal. A key scoped to a container sees only the goals inside it. Requires `read` scope.",
    response_model=list[GoalOut],
    responses=_auth_errors,
)
def api_goals(
    status: str | None = Query(None, description="Only goals in this status: active, completed or cancelled"),
    tz_offset: int = Query(0, ge=-840, le=840, description="Minutes east of UTC, for when a date is over"),
    db: Session = Depends(get_db),
    api_key: ApiKey = Depends(_get_api_key),
):
    _require_scope(api_key, "read")
    within = None
    if api_key.container_id:
        within = {api_key.container_id, *graph.descendants_of(db, api_key.container_id)}
    return goal_outlook.listing(db, status=status, tz_offset=tz_offset, within=within)
