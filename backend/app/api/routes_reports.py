"""Report submission, retrieval, filtering, status updates, and report audit history."""

from __future__ import annotations

import csv
import io
import json
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy import asc
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, require_roles
from backend.app.auditing.service import record_audit_event
from backend.app.database.session import get_db
from backend.app.models.db_models import AuditLog, User
from backend.app.schemas import (
    AuditLogOut,
    BatchReportRequest,
    BulkImportResponse,
    ModerationDecisionOut,
    ModelPredictionOut,
    ModeratorReviewOut,
    PaginatedReportsOut,
    ReportCreateRequest,
    ReportDetailOut,
    ReportStatusUpdateRequest,
    ReportSummaryOut,
    SeverityPredictionOut,
)
from backend.app.services.ml_service import MLOrchestratorService, get_ml_service
from backend.app.services.report_service import (
    get_report_by_id,
    list_reports,
    parse_bulk_import_file,
    submit_report,
    to_report_summary,
)
from ml.classifiers.base import ModelUnavailableError


router = APIRouter(prefix="/reports", tags=["Reports"])


def _to_detail(report) -> ReportDetailOut:
    summary = to_report_summary(report)
    return ReportDetailOut(
        **summary.model_dump(),
        model_predictions=[ModelPredictionOut.model_validate(p) for p in report.model_predictions],
        severity_prediction=(
            SeverityPredictionOut.model_validate(report.severity_prediction)
            if report.severity_prediction
            else None
        ),
        moderation_decision=(
            ModerationDecisionOut.model_validate(report.moderation_decision)
            if report.moderation_decision
            else None
        ),
        reviews=[ModeratorReviewOut.model_validate(rv) for rv in report.reviews],
    )


@router.post("", response_model=ReportDetailOut, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreateRequest,
    db: Session = Depends(get_db),
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    current_user: User = Depends(get_current_user),
) -> ReportDetailOut:
    try:
        report = submit_report(db=db, payload=payload, ml_service=ml_service, actor=current_user)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ModelUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    return _to_detail(report)


@router.get("", response_model=PaginatedReportsOut)
def get_reports(
    search: Optional[str] = Query(default=None),
    platform: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    report_status: Optional[str] = Query(default=None, alias="status"),
    action: Optional[str] = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> PaginatedReportsOut:
    items, total = list_reports(
        db,
        search=search,
        platform=platform,
        category=category,
        severity=severity,
        status=report_status,
        action=action,
        submitted_by_user_id=current_user.id if current_user.role == "user" else None,
        page=page,
        page_size=page_size,
    )
    return PaginatedReportsOut(items=items, total=total, page=page, page_size=page_size)


@router.post("/batch", response_model=List[ReportSummaryOut], status_code=status.HTTP_201_CREATED)
def batch_create_reports(
    payload: BatchReportRequest,
    db: Session = Depends(get_db),
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    current_user: User = Depends(require_roles("admin", "moderator")),
) -> List[ReportSummaryOut]:
    created: List[ReportSummaryOut] = []
    for idx, item in enumerate(payload.items):
        req = ReportCreateRequest(
            platform=item.platform,
            external_content_id=item.external_content_id or f"batch-{idx + 1}",
            content_text=item.content_text,
            report_reason=item.report_reason,
            reporter_ref=item.reporter_ref or current_user.username,
            auto_analyze=True,
        )
        rep = submit_report(db=db, payload=req, ml_service=ml_service, actor=current_user)
        created.append(to_report_summary(rep))
    return created


@router.post("/import", response_model=BulkImportResponse, status_code=status.HTTP_201_CREATED)
async def import_reports_file(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    current_user: User = Depends(get_current_user),
) -> BulkImportResponse:
    """Import a .csv or .json batch of reported content and run full Hybrid AI triage & review routing."""
    raw_bytes = await file.read()
    filename = file.filename or "upload.csv"
    try:
        file_fmt, parsed_items = parse_bulk_import_file(
            filename=filename,
            raw_bytes=raw_bytes,
            default_reporter=current_user.username,
        )
    except (ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    summaries: List[ReportSummaryOut] = []
    counts_by_action: dict[str, int] = {"ALLOW": 0, "WARN": 0, "REMOVE": 0, "ESCALATE": 0}
    counts_by_platform: dict[str, int] = {}
    trust_scores: List[float] = []

    try:
        for idx, item in enumerate(parsed_items):
            req = ReportCreateRequest(
                platform=item.platform,
                external_content_id=item.external_content_id or f"import-{idx + 1}",
                content_text=item.content_text,
                report_reason=item.report_reason,
                reporter_ref=current_user.username if current_user.role == "user" else (item.reporter_ref or current_user.username),
                auto_analyze=True,
            )
            rep = submit_report(db=db, payload=req, ml_service=ml_service, actor=current_user)
            summary = to_report_summary(rep)
            summaries.append(summary)
            act = summary.recommended_action or "ESCALATE"
            counts_by_action[act] = counts_by_action.get(act, 0) + 1
            counts_by_platform[summary.platform] = counts_by_platform.get(summary.platform, 0) + 1
            if summary.report_trust_score is not None:
                trust_scores.append(summary.report_trust_score)
    except ModelUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    avg_trust = round(sum(trust_scores) / len(trust_scores), 4) if trust_scores else 0.0
    return BulkImportResponse(
        filename=filename,
        file_format=file_fmt,  # type: ignore[arg-type]
        total_imported=len(summaries),
        escalated_count=counts_by_action.get("ESCALATE", 0),
        avg_trust_score=avg_trust,
        counts_by_action=counts_by_action,
        counts_by_platform=counts_by_platform,
        items=summaries,
    )


@router.get("/export")
def export_reports(
    fmt: str = Query(default="csv", pattern="^(csv|json)$"),
    platform: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    report_status: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator", "analyst")),
):
    items, _ = list_reports(
        db,
        platform=platform,
        severity=severity,
        status=report_status,
        page=1,
        page_size=500,
    )
    rows = [item.model_dump(mode="json") for item in items]
    if fmt == "json":
        buf = io.BytesIO(json.dumps(rows, indent=2).encode("utf-8"))
        return StreamingResponse(
            buf,
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="moderation_reports.json"'},
        )

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(
        [
            "report_code",
            "platform",
            "external_content_id",
            "content_text",
            "report_trust_score",
            "policy_section",
            "ai_classification",
            "severity_level",
            "severity_score",
            "recommended_action",
            "final_action",
            "status",
            "report_count",
            "created_at",
        ]
    )
    for r in rows:
        writer.writerow(
            [
                r["report_code"],
                r["platform"],
                r["external_content_id"],
                r["content_text"],
                r.get("report_trust_score"),
                r.get("policy_section"),
                r["report_reason"],
                r["severity_level"],
                r["severity_score"],
                r["recommended_action"],
                r["final_action"],
                r["status"],
                r["report_count"],
                r["created_at"],
            ]
        )
    return StreamingResponse(
        io.BytesIO(out.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="moderation_reports.csv"'},
    )


@router.get("/{report_id}", response_model=ReportDetailOut)
def get_report(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> ReportDetailOut:
    report = get_report_by_id(db, report_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Report {report_id} not found.")
    if current_user.role == "user" and report.submitted_by_user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access restricted to your own reports.")
    return _to_detail(report)


@router.patch("/{report_id}/status", response_model=ReportDetailOut)
def update_report_status(
    report_id: int,
    payload: ReportStatusUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("admin", "moderator")),
) -> ReportDetailOut:
    report = get_report_by_id(db, report_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Report {report_id} not found.")
    prev = report.status
    report.status = payload.status
    record_audit_event(
        db,
        report_id=report.id,
        entity_type="report",
        entity_id=report.report_code,
        actor_id=current_user.id,
        actor_name=current_user.username,
        event_type="REPORT_STATUS_UPDATED",
        previous_status=prev,
        new_status=payload.status,
        details={"reason": payload.reason or ""},
    )
    db.commit()
    return _to_detail(get_report_by_id(db, report_id))


@router.get("/{report_id}/audit", response_model=List[AuditLogOut])
def get_report_audit_history(
    report_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> List[AuditLogOut]:
    report = get_report_by_id(db, report_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Report {report_id} not found.")
    if current_user.role == "user" and report.submitted_by_user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access restricted to your own reports.")
    logs = (
        db.query(AuditLog)
        .filter(AuditLog.report_id == report_id)
        .order_by(asc(AuditLog.created_at), asc(AuditLog.id))
        .all()
    )
    return [AuditLogOut.model_validate(entry) for entry in logs]
