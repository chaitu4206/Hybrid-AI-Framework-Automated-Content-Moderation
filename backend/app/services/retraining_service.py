"""Feedback management, controlled retraining, and model version promotion service."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy import desc
from sqlalchemy.orm import Session

from backend.app.auditing.service import record_audit_event
from backend.app.core.config import get_settings
from backend.app.models.db_models import (
    FeedbackRecord,
    ModelVersion,
    ModeratorReview,
    SeverityPrediction,
    User,
)
from backend.app.schemas import FeedbackCreateRequest, RetrainRequest
from backend.app.services.ml_service import MLOrchestratorService
from ml.evaluation.metrics_loader import load_all_baseline_evaluations
from ml.retraining.retrainer import retrain_bert_candidate, retrain_severity_candidate


def ensure_baseline_model_versions(db: Session, ml_service: MLOrchestratorService) -> None:
    """Seed baseline model_versions records on startup from actual registry & evaluation files."""
    if db.query(ModelVersion).count() > 0:
        return

    evals = load_all_baseline_evaluations()
    settings = get_settings()
    for mod in ("toxicity", "hate_speech", "spam", "sensitive", "violence"):
        clf = ml_service.pipeline.classifiers[mod]
        db.add(
            ModelVersion(
                module_name=mod,
                version_tag=clf.model_version,
                artifact_path=str(clf.model_dir),
                metrics_json=evals.get(mod, {}),
                dataset_version="baseline-v1",
                is_production=True,
                validation_status="APPROVED",
                notes="Imported pre-trained BERT module from existing repository.",
            )
        )

    sev_metrics = ml_service.severity_scorer.get_evaluation_metrics()
    db.add(
        ModelVersion(
            module_name="severity",
            version_tag=ml_service.severity_scorer.model_version,
            artifact_path=settings.SEVERITY_MODEL_PATH,
            metrics_json=sev_metrics,
            dataset_version="baseline-v1",
            is_production=True,
            validation_status="APPROVED",
            notes="Random Forest severity classifier trained on multi-classifier feature schema.",
        )
    )
    db.commit()


def create_feedback_from_review(
    db: Session,
    payload: FeedbackCreateRequest,
    actor: User,
) -> FeedbackRecord:
    review = db.query(ModeratorReview).filter(ModeratorReview.id == payload.review_id).first()
    if review is None:
        raise ValueError(f"ModeratorReview id={payload.review_id} not found.")

    fb = FeedbackRecord(
        review_id=review.id,
        report_id=review.report_id,
        content_text=review.report.content.content_text,
        target_module=payload.target_module,
        original_label=payload.original_label,
        corrected_label=payload.corrected_label,
        is_reviewed=True,
        is_validated=True,
    )
    db.add(fb)
    db.flush()

    record_audit_event(
        db,
        report_id=review.report_id,
        entity_type="feedback_record",
        entity_id=str(fb.id),
        actor_id=actor.id,
        actor_name=actor.username,
        event_type="FEEDBACK_RECORDED",
        details={
            "target_module": fb.target_module,
            "original_label": fb.original_label,
            "corrected_label": fb.corrected_label,
        },
    )
    db.commit()
    db.refresh(fb)
    return fb


def run_controlled_retraining(
    db: Session,
    payload: RetrainRequest,
    ml_service: MLOrchestratorService,
    actor: User,
) -> Dict[str, Any]:
    settings = get_settings()
    retraining_dir = Path(settings.RETRAINING_DIR)

    # Strictly select ONLY human-reviewed & validated feedback for this module
    fb_rows: List[FeedbackRecord] = (
        db.query(FeedbackRecord)
        .filter(
            FeedbackRecord.target_module == payload.target_module,
            FeedbackRecord.is_reviewed.is_(True),
            FeedbackRecord.is_validated.is_(True),
        )
        .order_by(FeedbackRecord.created_at.asc())
        .all()
    )

    records_payload: List[Dict[str, Any]] = []
    for row in fb_rows:
        item: Dict[str, Any] = {
            "id": row.id,
            "report_id": row.report_id,
            "content_text": row.content_text,
            "target_module": row.target_module,
            "original_label": row.original_label,
            "corrected_label": row.corrected_label,
            "is_reviewed": row.is_reviewed,
            "is_validated": row.is_validated,
        }
        if payload.target_module == "severity":
            sev = db.query(SeverityPrediction).filter(SeverityPrediction.report_id == row.report_id).first()
            if sev:
                item["feature_vector"] = sev.feature_vector_json
        records_payload.append(item)

    if payload.target_module == "severity":
        prod_metrics_path = Path(settings.SEVERITY_MODEL_PATH).parent / "evaluation_metrics.json"
        outcome = retrain_severity_candidate(
            feedback_records=records_payload,
            retraining_dir=retraining_dir,
            production_metrics_path=prod_metrics_path,
            dataset_version=payload.dataset_version,
        )
    else:
        outcome = retrain_bert_candidate(
            target_module=payload.target_module,
            feedback_records=records_payload,
            model_registry_dir=Path(settings.MODEL_REGISTRY_DIR),
            retraining_dir=retraining_dir,
            dataset_version=payload.dataset_version,
        )

    passed_gate = bool(outcome["comparison"].get("passed_validation_gate", False))
    promote_now = bool(payload.auto_promote_if_better and passed_gate)

    if promote_now:
        db.query(ModelVersion).filter(
            ModelVersion.module_name == payload.target_module,
            ModelVersion.is_production.is_(True),
        ).update({"is_production": False})

    mv = ModelVersion(
        module_name=payload.target_module,
        version_tag=outcome["version_tag"],
        artifact_path=outcome["artifact_path"],
        metrics_json={
            "candidate": outcome["candidate_metrics"],
            "baseline": outcome["production_baseline_metrics"],
            "comparison": outcome["comparison"],
        },
        dataset_version=outcome["dataset_version"],
        is_production=promote_now,
        validation_status="APPROVED" if promote_now else outcome["validation_status"],
        approved_by=actor.id if promote_now else None,
        notes=f"Retrained with {outcome['feedback_samples_used']} reviewed feedback record(s).",
    )
    db.add(mv)

    if passed_gate:
        for row in fb_rows:
            row.used_in_retraining = True
            row.dataset_version = outcome["dataset_version"]

    record_audit_event(
        db,
        entity_type="model_version",
        entity_id=outcome["version_tag"],
        actor_id=actor.id,
        actor_name=actor.username,
        event_type="MODEL_RETRAINED",
        previous_status="CANDIDATE",
        new_status=mv.validation_status,
        details={
            "module_name": payload.target_module,
            "feedback_samples_used": outcome["feedback_samples_used"],
            "comparison": outcome["comparison"],
            "promoted": promote_now,
        },
    )
    db.commit()
    db.refresh(mv)

    if promote_now and payload.target_module == "severity":
        ml_service.severity_scorer.model_path = Path(outcome["artifact_path"])
        ml_service.severity_scorer.metrics_path = Path(outcome["artifact_path"]).parent / "evaluation_metrics.json"
        ml_service.severity_scorer._pipeline = None
        ml_service.severity_scorer.load()
        ml_service.severity_scorer.model_version = mv.version_tag

    return {"model_version": mv, "retraining_report": outcome}


def promote_model_version(
    db: Session,
    version_id: int,
    ml_service: MLOrchestratorService,
    actor: User,
) -> ModelVersion:
    mv = db.query(ModelVersion).filter(ModelVersion.id == version_id).first()
    if mv is None:
        raise ValueError(f"ModelVersion id={version_id} not found.")
    if mv.validation_status == "REJECTED":
        raise ValueError("Cannot promote a model version that failed validation checks.")

    db.query(ModelVersion).filter(
        ModelVersion.module_name == mv.module_name,
        ModelVersion.is_production.is_(True),
    ).update({"is_production": False})

    mv.is_production = True
    mv.validation_status = "APPROVED"
    mv.approved_by = actor.id

    if mv.module_name == "severity":
        ml_service.severity_scorer.model_path = Path(mv.artifact_path)
        ml_service.severity_scorer.metrics_path = Path(mv.artifact_path).parent / "evaluation_metrics.json"
        ml_service.severity_scorer._pipeline = None
        ml_service.severity_scorer.model_version = mv.version_tag
    elif mv.module_name in ml_service.pipeline.MODULE_ORDER:
        ml_service.pipeline.reload_module(mv.module_name, mv.artifact_path, mv.version_tag)

    record_audit_event(
        db,
        entity_type="model_version",
        entity_id=mv.version_tag,
        actor_id=actor.id,
        actor_name=actor.username,
        event_type="MODEL_PROMOTED",
        previous_status="VALIDATED",
        new_status="APPROVED",
        details={"module_name": mv.module_name, "artifact_path": mv.artifact_path},
    )
    db.commit()
    db.refresh(mv)
    return mv


def list_model_versions(db: Session, module_name: Optional[str] = None) -> List[ModelVersion]:
    q = db.query(ModelVersion)
    if module_name:
        q = q.filter(ModelVersion.module_name == module_name)
    return q.order_by(desc(ModelVersion.trained_at)).all()
