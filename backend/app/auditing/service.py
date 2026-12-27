"""Audit logging helpers."""

from __future__ import annotations

from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from backend.app.models.db_models import AuditLog


def record_audit_event(
    db: Session,
    *,
    entity_type: str,
    entity_id: str,
    event_type: str,
    report_id: Optional[int] = None,
    actor_id: Optional[int] = None,
    actor_name: str = "system",
    previous_status: Optional[str] = None,
    new_status: Optional[str] = None,
    details: Optional[Dict[str, Any]] = None,
) -> AuditLog:
    entry = AuditLog(
        report_id=report_id,
        entity_type=entity_type,
        entity_id=str(entity_id),
        actor_id=actor_id,
        actor_name=actor_name,
        event_type=event_type,
        previous_status=previous_status,
        new_status=new_status,
        details_json=details or {},
    )
    db.add(entry)
    return entry
