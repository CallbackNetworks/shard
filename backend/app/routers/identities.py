from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.routers.deps import get_identity_or_404
from app.schemas import IdentityOut
from app.services import graph

# Reads only. An identity is a ``shareable``/``subscribable`` node whose create/update/
# delete go through the single graph write surface ``/api/nodes`` (ADR-0041 B — the write
# core seeds the ``share_token`` for any shareable type); project links are ``owns``
# edges via ``/api/nodes/{id}/edges``, and the share facade (rotate-token/PIN/expiry) uses
# the generic ``/api/nodes/{id}/share/*`` endpoints. This router keeps the enriched identity
# reads (list, linked projects) that ``IdentityOut`` callers need.
router = APIRouter(prefix="/identities", tags=["identities"])


def _enrich(identity: graph.IdentityView, db: Session) -> IdentityOut:
    out = IdentityOut.model_validate(identity)
    out.project_count = len(graph.project_ids_for_identity(db, identity.id))
    out.share_pin_set = identity.share_pin_hash is not None
    out.share_expires_at = identity.share_expires_at
    return out


@router.get("", response_model=list[IdentityOut])
def list_identities(db: Session = Depends(get_db)):
    return [_enrich(i, db) for i in graph.all_identities(db)]


# ── Reads: linked projects ────────────────────────────────────────


@router.get("/{identity_id}/projects")
def get_identity_projects(identity_id: str, db: Session = Depends(get_db)):
    get_identity_or_404(identity_id, db)
    return [{"id": p.id, "name": p.name, "status": p.status} for p in graph.projects_for_identity(db, identity_id)]


# The identity-shaped share-view count is gone with ADR-0070/0073 for the same reason
# as the project one: the share panel reads /api/nodes/{id}/share-views.
