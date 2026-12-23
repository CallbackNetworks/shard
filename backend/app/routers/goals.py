from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.routers.deps import get_goal_or_404
from app.schemas import GoalOut
from app.services import goal_outlook

# Reads only. A goal is a ``container``-role node (ADR-0041), so its create/update/
# delete go through the single graph write surface ``/api/nodes`` (+ the role-driven
# dispatcher) exactly like any other node; project links are ``contains`` edges managed
# via ``/api/nodes/{id}/edges``. This router keeps the enriched goal read shape
# (per-project breakdown, task-weighted subtree progress and the outlook of ADR-0181),
# built once in ``services/goal_outlook`` for this door and ``/api/v1/goals`` alike.
router = APIRouter(prefix="/goals", tags=["goals"])


@router.get("", response_model=list[GoalOut])
def list_goals(
    status_filter: str | None = Query(None, alias="status"),
    tz_offset: int = Query(0, ge=-840, le=840, description="Minutes east of UTC, for when a date is over"),
    db: Session = Depends(get_db),
):
    return goal_outlook.listing(db, status=status_filter, tz_offset=tz_offset)


@router.get("/{goal_id}", response_model=GoalOut)
def get_goal(goal_id: str, tz_offset: int = Query(0, ge=-840, le=840), db: Session = Depends(get_db)):
    get_goal_or_404(goal_id, db)
    return goal_outlook.listing(db, tz_offset=tz_offset, within={goal_id})[0]
