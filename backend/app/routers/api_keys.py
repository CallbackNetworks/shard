import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import ApiKey
from app.schemas import ApiKeyCreate, ApiKeyCreateOut, ApiKeyOut, ApiKeyUpdate
from app.services import graph
from app.services.activity import log_activity

router = APIRouter(prefix="/api-keys", tags=["api-keys"])


def _generate_key() -> str:
    return f"tdp_{secrets.token_hex(24)}"


def _hash_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def _validate_container(db: Session, container_id: str | None) -> None:
    """A key's scope must be a project or identity — anything else can't be walked via ``contains`` (ADR-0107)."""
    if container_id is None:
        return
    node = graph.get_node(db, container_id)
    if node is None or not graph.has_role(db, node.type, graph.ROLE_CONTAINER):
        raise HTTPException(status_code=422, detail="container_id must reference a project or identity")


@router.get("", response_model=list[ApiKeyOut])
def list_api_keys(db: Session = Depends(get_db)):
    keys = db.query(ApiKey).order_by(ApiKey.created_at.desc()).all()
    return [ApiKeyOut.from_model(k) for k in keys]


@router.post("", response_model=ApiKeyCreateOut, status_code=status.HTTP_201_CREATED)
def create_api_key(body: ApiKeyCreate, db: Session = Depends(get_db)):
    _validate_container(db, body.container_id)
    raw_key = _generate_key()
    api_key = ApiKey(
        name=body.name,
        key_hash=_hash_key(raw_key),
        key_last4=raw_key[-4:],
        container_id=body.container_id,
        scopes=body.scopes,
    )
    db.add(api_key)
    db.flush()
    log_activity(
        db, "api_key.created", actor=None, detail=f'API key "{api_key.name}" created', meta={"key_id": api_key.id}
    )
    db.commit()
    db.refresh(api_key)
    out = ApiKeyOut.from_model(api_key)
    return ApiKeyCreateOut(**out.model_dump(), key=raw_key)


@router.patch("/{key_id}", response_model=ApiKeyOut)
def update_api_key(key_id: str, body: ApiKeyUpdate, db: Session = Depends(get_db)):
    api_key = db.query(ApiKey).filter(ApiKey.id == key_id).first()
    if not api_key:
        raise HTTPException(status_code=404, detail="API key not found")
    fields = body.model_dump(exclude_none=True)
    if "container_id" in fields:
        _validate_container(db, fields["container_id"])
    for field, value in fields.items():
        setattr(api_key, field, value)
    log_activity(
        db,
        "api_key.updated",
        actor=None,
        detail=f'API key "{api_key.name}" updated',
        meta={"key_id": api_key.id, "fields": sorted(fields)},
    )
    db.commit()
    db.refresh(api_key)
    return ApiKeyOut.from_model(api_key)


@router.post("/{key_id}/rotate", response_model=ApiKeyCreateOut)
def rotate_api_key(key_id: str, db: Session = Depends(get_db)):
    api_key = db.query(ApiKey).filter(ApiKey.id == key_id).first()
    if not api_key:
        raise HTTPException(status_code=404, detail="API key not found")
    raw_key = _generate_key()
    api_key.key = None
    api_key.key_hash = _hash_key(raw_key)
    api_key.key_last4 = raw_key[-4:]
    api_key.last_used_at = None  # a fresh secret has no usage history of its own
    log_activity(
        db, "api_key.rotated", actor=None, detail=f'API key "{api_key.name}" rotated', meta={"key_id": api_key.id}
    )
    db.commit()
    db.refresh(api_key)
    out = ApiKeyOut.from_model(api_key)
    return ApiKeyCreateOut(**out.model_dump(), key=raw_key)


@router.delete("/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_api_key(key_id: str, db: Session = Depends(get_db)):
    api_key = db.query(ApiKey).filter(ApiKey.id == key_id).first()
    if not api_key:
        raise HTTPException(status_code=404, detail="API key not found")
    log_activity(
        db, "api_key.deleted", actor=None, detail=f'API key "{api_key.name}" deleted', meta={"key_id": api_key.id}
    )
    db.delete(api_key)
    db.commit()
