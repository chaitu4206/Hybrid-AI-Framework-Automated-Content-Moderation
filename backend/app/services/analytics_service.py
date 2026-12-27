"""Analytics and dashboard telemetry derived strictly from database records."""

from __future__ import annotations

from typing import Any, Dict, List

from sqlalchemy import func
from sqlalchemy.orm import Session

from backend.app.models.db_models import (
    ModelPrediction,
    ModerationDecision,
    ModeratorReview,
    Report,
    SeverityPrediction,
)


def get_dashboard_statistics(db: Session) -> Dict[str, Any]:
    total_reports = db.query(func.count(Report.id)).scalar() or 0
    pending_reports = db.query(func.count(Report.id)).filter(Report.status == "PENDING").scalar() or 0
    processed_reports = (
        db.query(func.count(Report.id))
        .filter(Report.status.in_(["PROCESSED", "REVIEWED"]))
        .scalar()
        or 0
    )
    escalated_reports = db.query(func.count(Report.id)).filter(Report.status == "ESCALATED").scalar() or 0
    reviewed_reports = db.query(func.count(Report.id)).filter(Report.status == "REVIEWED").scalar() or 0
    high_severity_reports = (
        db.query(func.count(SeverityPrediction.id))
        .filter(SeverityPrediction.severity_level == "High")
        .scalar()
        or 0
    )
    override_count = (
        db.query(func.count(ModeratorReview.id))
        .filter(ModeratorReview.is_override.is_(True))
        .scalar()
        or 0
    )

    platform_rows = (
        db.query(Report.platform, func.count(Report.id))
        .group_by(Report.platform)
        .all()
    )
    platform_distribution = [{"platform": p, "count": int(c)} for p, c in platform_rows]

    violation_rows = (
        db.query(ModelPrediction.classifier_name, func.count(ModelPrediction.id))
        .filter(ModelPrediction.is_violation.is_(True))
        .group_by(ModelPrediction.classifier_name)
        .all()
    )
    violation_counts = {name: int(c) for name, c in violation_rows}
    all_modules = ["toxicity", "hate_speech", "spam", "sensitive", "violence"]
    violation_distribution = [
        {"category": m, "count": violation_counts.get(m, 0)} for m in all_modules
    ]

    sev_rows = (
        db.query(SeverityPrediction.severity_level, func.count(SeverityPrediction.id))
        .group_by(SeverityPrediction.severity_level)
        .all()
    )
    sev_counts = {lvl: int(c) for lvl, c in sev_rows}
    severity_distribution = [
        {"severity": lvl, "count": sev_counts.get(lvl, 0)} for lvl in ("Low", "Medium", "High")
    ]

    dec_rows = (
        db.query(ModerationDecision.final_action, func.count(ModerationDecision.id))
        .group_by(ModerationDecision.final_action)
        .all()
    )
    dec_counts = {act: int(c) for act, c in dec_rows}
    decision_distribution = [
        {"action": act, "count": dec_counts.get(act, 0)} for act in ("ALLOW", "WARN", "REMOVE", "ESCALATE")
    ]

    return {
        "totals": {
            "total_reports": int(total_reports),
            "pending_reports": int(pending_reports),
            "processed_reports": int(processed_reports),
            "escalated_reports": int(escalated_reports),
            "reviewed_reports": int(reviewed_reports),
            "high_severity_reports": int(high_severity_reports),
            "override_count": int(override_count),
        },
        "platform_distribution": platform_distribution,
        "violation_distribution": violation_distribution,
        "severity_distribution": severity_distribution,
        "decision_distribution": decision_distribution,
    }


def get_moderation_trends(db: Session) -> Dict[str, Any]:
    reports = db.query(Report).order_by(Report.created_at.asc()).all()
    preds = (
        db.query(ModelPrediction, Report.created_at)
        .join(Report, ModelPrediction.report_id == Report.id)
        .filter(ModelPrediction.is_violation.is_(True))
        .all()
    )

    by_day: Dict[str, Dict[str, Any]] = {}
    for r in reports:
        day = r.created_at.strftime("%Y-%m-%d")
        if day not in by_day:
            by_day[day] = {
                "date": day,
                "total": 0,
                "toxicity": 0,
                "hate_speech": 0,
                "spam": 0,
                "sensitive": 0,
                "violence": 0,
            }
        by_day[day]["total"] += 1

    for pred, created_at in preds:
        day = created_at.strftime("%Y-%m-%d")
        if day in by_day and pred.classifier_name in by_day[day]:
            by_day[day][pred.classifier_name] += 1

    return {"daily_trends": list(by_day.values())}
