"""Human-in-the-loop moderation queue and review decision service."""

from __future__ import annotations

from typing import List, Optional, Tuple

from sqlalchemy import desc, or_
from sqlalchemy.orm import Session, joinedload

from backend.app.auditing.service import record_audit_event
from backend.app.models.db_models import (
    FeedbackRecord,
    ModerationDecision,
    ModeratorReview,
    Report,
    SeverityPrediction,
    User,
)
from backend.app.schemas import ModeratorDecisionRequest, ReportSummaryOut
from backend.app.services.report_service import get_report_by_id, to_report_summary


def get_moderation_queue(
    db: Session,
    filter_type: Optional[str] = None,
    page: int = 1,
    page_size: int = 20,
) -> Tuple[List[ReportSummaryOut], int]:
    """Return reports needing human moderation (escalated, high-severity, low-confidence, pending)."""
    query = (
        db.query(Report)
        .join(Report.content)
        .outerjoin(Report.moderation_decision)
        .outerjoin(Report.severity_prediction)
        .options(
            joinedload(Report.content),
            joinedload(Report.model_predictions),
            joinedload(Report.severity_prediction),
            joinedload(Report.moderation_decision),
        )
    )

    if filter_type == "high_severity":
        query = query.filter(SeverityPrediction.severity_level == "High")
    elif filter_type == "low_confidence":
        query = query.filter(ModerationDecision.confidence_summary < 0.65)
    elif filter_type == "escalated":
        query = query.filter(Report.status == "ESCALATED")
    elif filter_type == "pending":
        query = query.filter(Report.status.in_(["PENDING", "ESCALATED"]))
    else:
        query = query.filter(
            or_(
                Report.status.in_(["PENDING", "ESCALATED"]),
                ModerationDecision.requires_human_review.is_(True),
                SeverityPrediction.severity_level == "High",
            )
        ).filter(Report.status != "REVIEWED")

    total = query.count()
    items = (
        query.order_by(desc(Report.priority_score), desc(Report.created_at))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return [to_report_summary(r) for r in items], total


def submit_moderator_review(
    db: Session,
    report_id: int,
    payload: ModeratorDecisionRequest,
    reviewer: User,
) -> Report:
    report = get_report_by_id(db, report_id)
    if report is None:
        raise ValueError(f"Report id={report_id} not found.")
    if report.moderation_decision is None:
        raise ValueError(f"Report id={report_id} has not been analyzed by AI pipeline yet.")

    decision = report.moderation_decision
    previous_action = decision.final_action
    recommended_action = decision.recommended_action
    is_override = payload.action_taken != recommended_action
    previous_status = report.status

    review = ModeratorReview(
        report_id=report.id,
        decision_id=decision.id,
        reviewer_id=reviewer.id,
        action_taken=payload.action_taken,
        previous_recommended_action=recommended_action,
        is_override=is_override,
        corrected_category=payload.corrected_category,
        moderator_comment=payload.moderator_comment,
        justification=payload.justification,
    )
    db.add(review)
    db.flush()

    decision.final_action = payload.action_taken
    decision.is_overridden = is_override
    decision.requires_human_review = False
    report.status = "REVIEWED"

    record_audit_event(
        db,
        report_id=report.id,
        entity_type="moderator_review",
        entity_id=str(review.id),
        actor_id=reviewer.id,
        actor_name=reviewer.username,
        event_type="AI_DECISION_OVERRIDDEN" if is_override else "MODERATOR_APPROVED",
        previous_status=previous_status,
        new_status="REVIEWED",
        details={
            "recommended_action": recommended_action,
            "previous_final_action": previous_action,
            "action_taken": payload.action_taken,
            "is_override": is_override,
            "corrected_category": payload.corrected_category,
            "justification": payload.justification,
            "moderator_comment": payload.moderator_comment,
        },
    )

    # Automatically persist reviewed feedback when moderator specifies a target module correction
    # or overrides a severity/classification outcome.
    if payload.feedback_target_module and payload.feedback_corrected_label:
        original_lbl = "unknown"
        if payload.feedback_target_module == "severity" and report.severity_prediction:
            original_lbl = report.severity_prediction.severity_level
        else:
            for pred in report.model_predictions:
                if pred.classifier_name == payload.feedback_target_module:
                    original_lbl = pred.predicted_label
                    break

        fb = FeedbackRecord(
            review_id=review.id,
            report_id=report.id,
            content_text=report.content.content_text,
            target_module=payload.feedback_target_module,
            original_label=original_lbl,
            corrected_label=payload.feedback_corrected_label,
            is_reviewed=True,
            is_validated=True,
        )
        db.add(fb)
        db.flush()

        record_audit_event(
            db,
            report_id=report.id,
            entity_type="feedback_record",
            entity_id=str(fb.id),
            actor_id=reviewer.id,
            actor_name=reviewer.username,
            event_type="FEEDBACK_RECORDED",
            previous_status="REVIEWED",
            new_status="REVIEWED",
            details={
                "target_module": fb.target_module,
                "original_label": fb.original_label,
                "corrected_label": fb.corrected_label,
            },
        )

    db.commit()
    return get_report_by_id(db, report.id)  # type: ignore[return-value]
