"""Analytics and global audit log endpoints."""

from __future__ import annotations

import csv
import io
import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import desc
from sqlalchemy.orm import Session

from backend.app.api.deps import require_roles
from backend.app.database.session import get_db
from backend.app.models.db_models import AuditLog, User
from backend.app.schemas import AuditLogOut
from backend.app.services.analytics_service import get_dashboard_statistics, get_moderation_trends


router = APIRouter(tags=["Analytics & Auditing"])


@router.get("/analytics/dashboard")
def dashboard_stats(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> Dict[str, Any]:
    return get_dashboard_statistics(db)


@router.get("/analytics/violations")
def violation_stats(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> Dict[str, Any]:
    stats = get_dashboard_statistics(db)
    return {
        "violation_distribution": stats["violation_distribution"],
        "platform_distribution": stats["platform_distribution"],
    }


@router.get("/analytics/severity")
def severity_stats(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> Dict[str, Any]:
    stats = get_dashboard_statistics(db)
    return {
        "severity_distribution": stats["severity_distribution"],
        "decision_distribution": stats["decision_distribution"],
    }


@router.get("/analytics/trends")
def moderation_trends(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> Dict[str, Any]:
    return get_moderation_trends(db)


@router.get("/auditing/logs", response_model=List[AuditLogOut])
def list_audit_logs(
    event_type: Optional[str] = Query(default=None),
    report_id: Optional[int] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> List[AuditLogOut]:
    query = db.query(AuditLog)
    if event_type:
        query = query.filter(AuditLog.event_type == event_type)
    if report_id is not None:
        query = query.filter(AuditLog.report_id == report_id)
    logs = query.order_by(desc(AuditLog.created_at), desc(AuditLog.id)).limit(limit).all()
    return [AuditLogOut.model_validate(entry) for entry in logs]


@router.get("/auditing/export")
def export_audit_logs(
    fmt: str = Query(default="csv", pattern="^(csv|json)$"),
    event_type: Optional[str] = Query(default=None),
    limit: int = Query(default=500, ge=1, le=2000),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
):
    query = db.query(AuditLog)
    if event_type:
        query = query.filter(AuditLog.event_type == event_type)
    logs = query.order_by(desc(AuditLog.created_at), desc(AuditLog.id)).limit(limit).all()
    rows = [AuditLogOut.model_validate(entry).model_dump(mode="json") for entry in logs]

    if fmt == "json":
        return StreamingResponse(
            io.BytesIO(json.dumps(rows, indent=2).encode("utf-8")),
            media_type="application/json",
            headers={"Content-Disposition": 'attachment; filename="audit_logs.json"'},
        )

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["id", "created_at", "event_type", "actor_name", "entity_type", "entity_id", "previous_status", "new_status", "details_json"])
    for r in rows:
        writer.writerow(
            [
                r["id"],
                r["created_at"],
                r["event_type"],
                r["actor_name"],
                r["entity_type"],
                r["entity_id"],
                r["previous_status"],
                r["new_status"],
                json.dumps(r["details_json"]),
            ]
        )
    return StreamingResponse(
        io.BytesIO(out.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="audit_logs.csv"'},
    )
