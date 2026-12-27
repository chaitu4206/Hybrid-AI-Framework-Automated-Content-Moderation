"""Feedback submission, controlled retraining, model version registry, and policy thresholds."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import desc
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, require_roles
from backend.app.auditing.service import record_audit_event
from backend.app.database.session import get_db
from backend.app.models.db_models import FeedbackRecord, User
from backend.app.schemas import (
    FeedbackCreateRequest,
    FeedbackRecordOut,
    ModelVersionOut,
    RetrainRequest,
    ThresholdsUpdateRequest,
)
from backend.app.services.ml_service import MLOrchestratorService, get_ml_service
from backend.app.services.retraining_service import (
    create_feedback_from_review,
    list_model_versions,
    promote_model_version,
    run_controlled_retraining,
)


router = APIRouter(tags=["Retraining & Settings"])


@router.post("/retraining/feedback", response_model=FeedbackRecordOut, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    payload: FeedbackCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator")),
) -> FeedbackRecordOut:
    try:
        fb = create_feedback_from_review(db=db, payload=payload, actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    return FeedbackRecordOut.model_validate(fb)


@router.get("/retraining/feedback", response_model=List[FeedbackRecordOut])
def list_feedback(
    target_module: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> List[FeedbackRecordOut]:
    q = db.query(FeedbackRecord)
    if target_module:
        q = q.filter(FeedbackRecord.target_module == target_module)
    rows = q.order_by(desc(FeedbackRecord.created_at)).limit(200).all()
    return [FeedbackRecordOut.model_validate(r) for r in rows]


@router.post("/retraining/start")
def start_retraining(
    payload: RetrainRequest,
    db: Session = Depends(get_db),
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    current_user: User = Depends(require_roles("admin", "moderator")),
) -> Dict[str, Any]:
    try:
        result = run_controlled_retraining(db=db, payload=payload, ml_service=ml_service, actor=current_user)
    except (ValueError, FileNotFoundError, RuntimeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return {
        "model_version": ModelVersionOut.model_validate(result["model_version"]),
        "retraining_report": result["retraining_report"],
    }


@router.get("/retraining/versions", response_model=List[ModelVersionOut])
def get_model_versions(
    module_name: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> List[ModelVersionOut]:
    versions = list_model_versions(db, module_name=module_name)
    return [ModelVersionOut.model_validate(v) for v in versions]


@router.post("/retraining/versions/{version_id}/promote", response_model=ModelVersionOut)
def approve_and_promote_version(
    version_id: int,
    db: Session = Depends(get_db),
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    current_user: User = Depends(require_roles("admin")),
) -> ModelVersionOut:
    try:
        promoted = promote_model_version(db=db, version_id=version_id, ml_service=ml_service, actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return ModelVersionOut.model_validate(promoted)


@router.get("/settings/thresholds")
def get_thresholds(
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> Dict[str, Any]:
    return ml_service.decision_engine.thresholds.to_dict()


@router.put("/settings/thresholds")
def update_thresholds(
    payload: ThresholdsUpdateRequest,
    db: Session = Depends(get_db),
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    current_user: User = Depends(require_roles("admin")),
) -> Dict[str, Any]:
    try:
        updated = ml_service.decision_engine.update_thresholds(payload.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    record_audit_event(
        db,
        entity_type="decision_thresholds",
        entity_id="global",
        actor_id=current_user.id,
        actor_name=current_user.username,
        event_type="THRESHOLDS_UPDATED",
        details=updated.to_dict(),
    )
    db.commit()
    return updated.to_dict()
