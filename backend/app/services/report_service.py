"""Report submission, deduplication, AI pipeline execution, and querying service."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import csv
import hashlib
import io
import json
from typing import Any, Dict, List, Optional, Tuple
import uuid

from sqlalchemy import desc, func, or_
from sqlalchemy.orm import Session, joinedload

from backend.app.auditing.service import record_audit_event
from backend.app.models.db_models import (
    ModelPrediction,
    ModerationDecision,
    ModeratorReview,
    Report,
    ReportedContent,
    SeverityPrediction,
    User,
)
from backend.app.schemas import (
    BatchReportItem,
    ReportCreateRequest,
    ReportSummaryOut,
    normalize_platform,
)
from backend.app.services.ml_service import MLOrchestratorService
from ml.preprocessing.text_cleaner import sanitize_report_text


def compute_content_hash(platform: str, external_content_id: str, sanitized_text: str) -> str:
    payload = f"{platform.lower()}::{external_content_id.strip()}::{sanitized_text.lower()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def compute_priority_score(
    severity_score: Optional[float],
    requires_human_review: bool,
    report_count: int,
    max_confidence: Optional[float],
) -> float:
    base = (severity_score or 0.2) * 60.0
    review_boost = 20.0 if requires_human_review else 0.0
    freq_boost = min(15.0, float(report_count) * 2.5)
    uncertainty_boost = (1.0 - max_confidence) * 10.0 if max_confidence is not None else 0.0
    return round(min(100.0, base + review_boost + freq_boost + uncertainty_boost), 2)


def submit_report(
    db: Session,
    payload: ReportCreateRequest,
    ml_service: MLOrchestratorService,
    actor: Optional[User] = None,
) -> Report:
    sanitized_text = sanitize_report_text(payload.content_text)
    content_hash = compute_content_hash(payload.platform, payload.external_content_id, sanitized_text)
    now = datetime.now(timezone.utc)

    content = db.query(ReportedContent).filter(ReportedContent.content_hash == content_hash).first()
    is_duplicate = False
    if content is not None:
        is_duplicate = True
        content.report_count += 1
        content.last_reported_at = now
    else:
        content = ReportedContent(
            platform=payload.platform,
            external_content_id=payload.external_content_id,
            content_text=sanitized_text,
            content_hash=content_hash,
            report_count=1,
            first_reported_at=now,
            last_reported_at=now,
        )
        db.add(content)
        db.flush()

    effective_reporter_ref = actor.username if (actor and actor.role == "user") else payload.reporter_ref
    initial_reason = (payload.report_reason or "").strip() or "Pending AI classification"

    report_code = f"RPT-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:8].upper()}"
    report = Report(
        report_code=report_code,
        content_id=content.id,
        submitted_by_user_id=actor.id if actor else None,
        platform=payload.platform,
        report_reason=initial_reason,
        reporter_ref=effective_reporter_ref,
        reporter_credibility=payload.reporter_credibility,
        status="PENDING",
        priority_score=min(100.0, float(content.report_count) * 5.0),
        is_duplicate=is_duplicate,
    )
    db.add(report)
    db.flush()

    record_audit_event(
        db,
        report_id=report.id,
        entity_type="report",
        entity_id=report.report_code,
        actor_id=actor.id if actor else None,
        actor_name=actor.username if actor else payload.reporter_ref,
        event_type="REPORT_CREATED",
        previous_status=None,
        new_status="PENDING",
        details={
            "platform": payload.platform,
            "external_content_id": payload.external_content_id,
            "is_duplicate": is_duplicate,
            "content_report_count": content.report_count,
            "report_reason": initial_reason,
        },
    )

    if payload.auto_analyze:
        run_ai_pipeline_for_report(db=db, report=report, ml_service=ml_service, actor=actor)

    db.commit()
    return get_report_by_id(db, report.id)  # type: ignore[return-value]


def _compute_db_credibility_signals(
    db: Session,
    *,
    report: Report,
    content: ReportedContent,
) -> Dict[str, Any]:
    """Compute historical accuracy, recent content spikes, and reporter bursts from DB."""
    now = datetime.now(timezone.utc)
    window_start = now - timedelta(minutes=15)

    # 1. Recent spike count on same content (brigading indicator)
    recent_spike_count = (
        db.query(func.count(Report.id))
        .filter(Report.content_id == content.id, Report.created_at >= window_start)
        .scalar()
        or 1
    )

    # 2. Recent burst submissions by the same reporter
    reporter_recent_burst_count = (
        db.query(func.count(Report.id))
        .filter(Report.reporter_ref == report.reporter_ref, Report.created_at >= window_start)
        .scalar()
        or 1
    )

    # 3. Past accuracy from prior completed reports by same reporter (excluding current report)
    past_reports = (
        db.query(Report)
        .options(joinedload(Report.moderation_decision), joinedload(Report.reviews))
        .filter(Report.reporter_ref == report.reporter_ref, Report.id != report.id)
        .order_by(desc(Report.created_at))
        .limit(20)
        .all()
    )
    evaluated = 0
    accurate = 0
    for prev in past_reports:
        dec = prev.moderation_decision
        if not dec:
            continue
        evaluated += 1
        # A report is considered accurate if final action confirmed harm (WARN/REMOVE)
        # or a human moderator agreed without dismissing as benign false positive.
        if dec.final_action in ("WARN", "REMOVE"):
            accurate += 1
        elif dec.final_action == "ESCALATE":
            accurate += 1

    if evaluated > 0:
        historical_accuracy = accurate / evaluated
        if report.reporter_credibility is not None:
            reporter_accuracy = 0.5 * float(report.reporter_credibility) + 0.5 * historical_accuracy
        else:
            reporter_accuracy = historical_accuracy
    else:
        reporter_accuracy = report.reporter_credibility if report.reporter_credibility is not None else 0.65

    return {
        "reporter_past_accuracy": round(max(0.0, min(1.0, reporter_accuracy)), 4),
        "recent_spike_count": int(max(1, recent_spike_count)),
        "reporter_recent_burst_count": int(max(1, reporter_recent_burst_count)),
    }


def parse_bulk_import_file(filename: str, raw_bytes: bytes, default_reporter: str) -> Tuple[str, List[BatchReportItem]]:
    """Parse uploaded .csv or .json report batch into validated BatchReportItem entries."""
    lower = filename.lower().strip()
    try:
        text_content = raw_bytes.decode("utf-8-sig")
    except UnicodeDecodeError:
        text_content = raw_bytes.decode("latin-1", errors="replace")

    raw_rows: List[Dict[str, Any]] = []
    if lower.endswith(".json"):
        file_fmt = "json"
        parsed = json.loads(text_content)
        if isinstance(parsed, dict):
            raw_rows = parsed.get("items") or parsed.get("reports") or parsed.get("data") or []
        elif isinstance(parsed, list):
            raw_rows = parsed
        else:
            raise ValueError("JSON import must be a list of report objects or {\"items\": [...]}.")
    elif lower.endswith(".csv"):
        file_fmt = "csv"
        reader = csv.DictReader(io.StringIO(text_content))
        if not reader.fieldnames:
            raise ValueError("CSV file is empty or missing a header row.")
        raw_rows = [dict(row) for row in reader]
    else:
        raise ValueError("Unsupported file type. Please upload a .csv or .json file.")

    if not raw_rows:
        raise ValueError("No report rows found in the uploaded file.")
    if len(raw_rows) > 100:
        raise ValueError("Bulk import supports up to 100 reports per file.")

    items: List[BatchReportItem] = []
    for idx, row in enumerate(raw_rows):
        if not isinstance(row, dict):
            raise ValueError(f"Row {idx + 1} is not a valid object.")
        norm_row = {str(k).strip().lower(): v for k, v in row.items() if k is not None}
        text_val = (
            norm_row.get("content_text")
            or norm_row.get("text")
            or norm_row.get("content")
            or norm_row.get("comment")
            or norm_row.get("post")
            or norm_row.get("message")
        )
        if not text_val or not str(text_val).strip():
            raise ValueError(f"Row {idx + 1} is missing report text ('content_text', 'text', or 'content').")

        raw_platform = norm_row.get("platform") or norm_row.get("source") or "Other"
        ext_id = (
            norm_row.get("external_content_id")
            or norm_row.get("content_id")
            or norm_row.get("post_id")
            or norm_row.get("id")
        )
        reason_val = norm_row.get("report_reason") or norm_row.get("reason")
        reporter_val = norm_row.get("reporter_ref") or norm_row.get("reporter") or default_reporter
        items.append(
            BatchReportItem(
                platform=normalize_platform(str(raw_platform)),
                external_content_id=str(ext_id).strip()[:128] if ext_id else f"import-{idx + 1}",
                content_text=str(text_val).strip()[:10000],
                report_reason=str(reason_val).strip()[:255] if reason_val else None,
                reporter_ref=str(reporter_val).strip()[:128] if reporter_val else default_reporter,
            )
        )
    return file_fmt, items


def run_ai_pipeline_for_report(
    db: Session,
    report: Report,
    ml_service: MLOrchestratorService,
    actor: Optional[User] = None,
) -> Report:
    content = report.content or db.query(ReportedContent).filter(ReportedContent.id == report.content_id).one()
    db_signals = _compute_db_credibility_signals(db, report=report, content=content)
    repeated_pattern = min(1.0, max(0.0, (content.report_count - 1) / 5.0))

    analysis = ml_service.analyze(
        text=content.content_text,
        report_count=content.report_count,
        reporter_credibility=db_signals["reporter_past_accuracy"],
        repeated_reporting_pattern=repeated_pattern,
        recent_spike_count=db_signals["recent_spike_count"],
        reporter_recent_burst_count=db_signals["reporter_recent_burst_count"],
        platform=report.platform,
        report_reason=report.report_reason,
    )
    cred_res = analysis["credibility"]
    pipeline_res = analysis["pipeline"]
    policy_res = analysis["policy_mapping"]
    severity_res = analysis["severity"]
    decision_res = analysis["decision"]

    report.report_trust_score = cred_res.report_trust_score
    report.credibility_details_json = cred_res.to_dict()

    # Clear prior predictions if re-running AI analysis on the same report
    db.query(ModelPrediction).filter(ModelPrediction.report_id == report.id).delete()
    db.query(SeverityPrediction).filter(SeverityPrediction.report_id == report.id).delete()
    db.query(ModerationDecision).filter(ModerationDecision.report_id == report.id).delete()
    db.flush()

    for name, pred in pipeline_res.predictions.items():
        db.add(
            ModelPrediction(
                report_id=report.id,
                content_id=content.id,
                classifier_name=name,
                predicted_label=pred.predicted_label,
                confidence=pred.confidence,
                is_violation=pred.is_violation,
                probabilities_json=pred.probabilities,
                detected_sublabels_json=pred.detected_sublabels,
                thresholds_json=pred.thresholds,
                model_version=pred.model_version,
                latency_ms=pred.latency_ms,
            )
        )

    db.add(
        SeverityPrediction(
            report_id=report.id,
            severity_level=severity_res.severity_level,
            severity_score=severity_res.severity_score,
            probabilities_json=severity_res.probabilities,
            feature_vector_json=severity_res.features,
            contextual_guard_applied=severity_res.contextual_guard_applied,
            model_version=severity_res.model_version,
        )
    )

    db.add(
        ModerationDecision(
            report_id=report.id,
            recommended_action=decision_res.recommended_action,
            final_action=decision_res.recommended_action,
            confidence_summary=decision_res.confidence_summary,
            requires_human_review=decision_res.requires_human_review,
            review_triggers_json=decision_res.review_triggers,
            reasons_json=decision_res.reasons,
            explanation_text=decision_res.explanation_text,
            thresholds_snapshot_json=decision_res.thresholds_snapshot,
            policy_section=policy_res.primary_policy_section,
            policy_title=policy_res.primary_policy_title,
            mapped_policies_json=policy_res.mapped_policies,
            is_overridden=False,
        )
    )

    prev_status = report.status
    new_status = "ESCALATED" if decision_res.requires_human_review else "PROCESSED"
    report.status = new_status

    # Auto-populate AI-classified category summary when user did not supply a manual reason
    if not report.report_reason or report.report_reason == "Pending AI classification":
        if pipeline_res.active_violations:
            parts = []
            for mod in pipeline_res.active_violations:
                pred = pipeline_res.predictions[mod]
                if pred.detected_sublabels:
                    parts.append(f"{mod} ({', '.join(pred.detected_sublabels)})")
                else:
                    parts.append(mod)
            report.report_reason = "AI Classified: " + "; ".join(parts)
        else:
            report.report_reason = "AI Classified: Clean / No Violation"

    report.priority_score = compute_priority_score(
        severity_score=severity_res.severity_score,
        requires_human_review=decision_res.requires_human_review,
        report_count=content.report_count,
        max_confidence=pipeline_res.max_violation_confidence if pipeline_res.violation_count > 0 else pipeline_res.mean_confidence,
    )

    actor_id = actor.id if actor else None
    actor_name = actor.username if actor else "ai-pipeline"

    record_audit_event(
        db,
        report_id=report.id,
        entity_type="report_credibility",
        entity_id=report.report_code,
        actor_id=actor_id,
        actor_name=actor_name,
        event_type="CREDIBILITY_EVALUATED",
        previous_status=prev_status,
        new_status=prev_status,
        details=cred_res.to_dict(),
    )

    record_audit_event(
        db,
        report_id=report.id,
        entity_type="model_prediction",
        entity_id=report.report_code,
        actor_id=actor_id,
        actor_name=actor_name,
        event_type="AI_CLASSIFICATION_COMPLETED",
        previous_status=prev_status,
        new_status=prev_status,
        details={
            "active_violations": pipeline_res.active_violations,
            "violation_count": pipeline_res.violation_count,
            "disagreement_score": pipeline_res.disagreement_score,
            "primary_policy_section": policy_res.primary_policy_section,
            "primary_policy_title": policy_res.primary_policy_title,
            "errors": pipeline_res.errors,
            "total_latency_ms": pipeline_res.total_latency_ms,
        },
    )

    record_audit_event(
        db,
        report_id=report.id,
        entity_type="severity_prediction",
        entity_id=report.report_code,
        actor_id=actor_id,
        actor_name=actor_name,
        event_type="SEVERITY_PREDICTED",
        previous_status=prev_status,
        new_status=prev_status,
        details={
            "severity_level": severity_res.severity_level,
            "severity_score": severity_res.severity_score,
            "contextual_guard_applied": severity_res.contextual_guard_applied,
        },
    )

    record_audit_event(
        db,
        report_id=report.id,
        entity_type="moderation_decision",
        entity_id=report.report_code,
        actor_id=actor_id,
        actor_name=actor_name,
        event_type="DECISION_GENERATED",
        previous_status=prev_status,
        new_status=new_status,
        details={
            "recommended_action": decision_res.recommended_action,
            "requires_human_review": decision_res.requires_human_review,
            "review_triggers": decision_res.review_triggers,
            "explanation": decision_res.explanation_text,
        },
    )

    return report


def to_report_summary(report: Report) -> ReportSummaryOut:
    preds = report.model_predictions or []
    violations = [p.classifier_name for p in preds if p.is_violation]
    max_conf = max((p.confidence for p in preds), default=None)
    sev = report.severity_prediction
    dec = report.moderation_decision
    return ReportSummaryOut(
        id=report.id,
        report_code=report.report_code,
        content_id=report.content_id,
        submitted_by_user_id=report.submitted_by_user_id,
        platform=report.platform,
        external_content_id=report.content.external_content_id,
        content_text=report.content.content_text,
        report_reason=report.report_reason,
        reporter_ref=report.reporter_ref,
        reporter_credibility=report.reporter_credibility,
        report_count=report.content.report_count,
        status=report.status,
        priority_score=report.priority_score,
        is_duplicate=report.is_duplicate,
        report_trust_score=report.report_trust_score,
        credibility_details_json=report.credibility_details_json,
        created_at=report.created_at,
        updated_at=report.updated_at,
        severity_level=sev.severity_level if sev else None,
        severity_score=sev.severity_score if sev else None,
        recommended_action=dec.recommended_action if dec else None,
        final_action=dec.final_action if dec else None,
        requires_human_review=dec.requires_human_review if dec else False,
        violation_categories=violations,
        policy_section=dec.policy_section if dec else None,
        policy_title=dec.policy_title if dec else None,
        max_confidence=round(max_conf, 4) if max_conf is not None else None,
    )


def get_report_by_id(db: Session, report_id: int) -> Optional[Report]:
    return (
        db.query(Report)
        .options(
            joinedload(Report.content),
            joinedload(Report.model_predictions),
            joinedload(Report.severity_prediction),
            joinedload(Report.moderation_decision),
            joinedload(Report.reviews),
        )
        .execution_options(populate_existing=True)
        .filter(Report.id == report_id)
        .first()
    )


def list_reports(
    db: Session,
    *,
    search: Optional[str] = None,
    platform: Optional[str] = None,
    category: Optional[str] = None,
    severity: Optional[str] = None,
    status: Optional[str] = None,
    action: Optional[str] = None,
    submitted_by_user_id: Optional[int] = None,
    page: int = 1,
    page_size: int = 20,
) -> Tuple[List[ReportSummaryOut], int]:
    query = (
        db.query(Report)
        .join(Report.content)
        .options(
            joinedload(Report.content),
            joinedload(Report.model_predictions),
            joinedload(Report.severity_prediction),
            joinedload(Report.moderation_decision),
        )
    )

    if submitted_by_user_id is not None:
        query = query.filter(Report.submitted_by_user_id == submitted_by_user_id)
    if platform:
        query = query.filter(Report.platform == platform)
    if status:
        query = query.filter(Report.status == status)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(
            or_(
                Report.report_code.ilike(term),
                Report.report_reason.ilike(term),
                Report.reporter_ref.ilike(term),
                ReportedContent.content_text.ilike(term),
                ReportedContent.external_content_id.ilike(term),
            )
        )
    if severity:
        query = query.join(Report.severity_prediction).filter(SeverityPrediction.severity_level == severity)
    if action:
        query = query.join(Report.moderation_decision).filter(ModerationDecision.final_action == action)
    if category:
        query = query.filter(
            Report.model_predictions.any(
                (ModelPrediction.classifier_name == category) & (ModelPrediction.is_violation.is_(True))
            )
        )

    total = query.count()
    items = (
        query.order_by(desc(Report.priority_score), desc(Report.created_at))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return [to_report_summary(r) for r in items], total
