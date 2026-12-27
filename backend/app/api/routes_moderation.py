"""Human-in-the-loop moderation queue and review/override endpoints."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.app.api.deps import require_roles
from backend.app.api.routes_reports import _to_detail
from backend.app.database.session import get_db
from backend.app.models.db_models import User
from backend.app.moderation.service import get_moderation_queue, submit_moderator_review
from backend.app.schemas import ModeratorDecisionRequest, PaginatedReportsOut, ReportDetailOut


router = APIRouter(prefix="/moderation", tags=["Moderation Queue"])


@router.get("/queue", response_model=PaginatedReportsOut)
def list_moderation_queue(
    filter_type: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> PaginatedReportsOut:
    items, total = get_moderation_queue(db, filter_type=filter_type, page=page, page_size=page_size)
    return PaginatedReportsOut(items=items, total=total, page=page, page_size=page_size)


@router.post("/reports/{report_id}/decision", response_model=ReportDetailOut)
def submit_decision(
    report_id: int,
    payload: ModeratorDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator")),
) -> ReportDetailOut:
    try:
        updated = submit_moderator_review(db=db, report_id=report_id, payload=payload, reviewer=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _to_detail(updated)


@router.post("/reports/{report_id}/override", response_model=ReportDetailOut)
def override_ai_decision(
    report_id: int,
    payload: ModeratorDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator")),
) -> ReportDetailOut:
    try:
        updated = submit_moderator_review(db=db, report_id=report_id, payload=payload, reviewer=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    return _to_detail(updated)
