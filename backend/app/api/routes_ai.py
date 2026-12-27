"""AI classification, severity scoring, decision recommendation, and evaluation endpoints."""

from __future__ import annotations

from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.api.deps import get_current_user, require_roles
from backend.app.database.session import get_db
from backend.app.models.db_models import User
from backend.app.schemas import (
    AnalyzeTextRequest,
    ModerationDecisionOut,
    ModelPredictionOut,
    SeverityPredictionOut,
)
from backend.app.services.ml_service import MLOrchestratorService, get_ml_service
from backend.app.services.report_service import get_report_by_id, run_ai_pipeline_for_report
from ml.classifiers.base import ModelUnavailableError
from ml.policy_mapping import get_policy_catalog


router = APIRouter(prefix="/ai", tags=["AI Pipeline"])


@router.post("/analyze")
def analyze_text(
    payload: AnalyzeTextRequest,
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> Dict[str, Any]:
    """Run live 5-BERT + Random Forest severity + Decision Engine analysis without persisting a report."""
    try:
        res = ml_service.analyze(
            text=payload.text,
            report_count=payload.report_count,
            reporter_credibility=payload.reporter_credibility,
            repeated_reporting_pattern=payload.repeated_reporting_pattern,
            recent_spike_count=payload.recent_spike_count,
            reporter_recent_burst_count=payload.reporter_recent_burst_count,
            platform=payload.platform,
            report_reason=payload.report_reason,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except ModelUnavailableError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    return {
        "ingestion_context": res["ingestion_context"],
        "credibility": res["credibility"].to_dict(),
        "pipeline": res["pipeline"].to_dict(),
        "policy_mapping": res["policy_mapping"].to_dict(),
        "severity": res["severity"].to_dict(),
        "decision": res["decision"].to_dict(),
    }


@router.get("/policies")
def list_policy_catalog(_: User = Depends(get_current_user)) -> List[Dict[str, Any]]:
    """Return all Policy Mapping entries (Figure 6.3)."""
    return get_policy_catalog()


@router.post("/classify/{report_id}")
def run_report_classification(
    report_id: int,
    db: Session = Depends(get_db),
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    current_user: User = Depends(require_roles("admin", "moderator")),
) -> Dict[str, Any]:
    report = get_report_by_id(db, report_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Report {report_id} not found.")
    try:
        run_ai_pipeline_for_report(db=db, report=report, ml_service=ml_service, actor=current_user)
        db.commit()
    except ModelUnavailableError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc

    refreshed = get_report_by_id(db, report_id)
    return {
        "report_id": refreshed.id,
        "status": refreshed.status,
        "predictions": [ModelPredictionOut.model_validate(p) for p in refreshed.model_predictions],
        "severity": SeverityPredictionOut.model_validate(refreshed.severity_prediction),
        "decision": ModerationDecisionOut.model_validate(refreshed.moderation_decision),
    }


@router.get("/reports/{report_id}/predictions", response_model=List[ModelPredictionOut])
def get_report_predictions(
    report_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> List[ModelPredictionOut]:
    report = get_report_by_id(db, report_id)
    if report is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Report {report_id} not found.")
    return [ModelPredictionOut.model_validate(p) for p in report.model_predictions]


@router.get("/reports/{report_id}/severity", response_model=SeverityPredictionOut)
def get_report_severity(
    report_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> SeverityPredictionOut:
    report = get_report_by_id(db, report_id)
    if report is None or report.severity_prediction is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Severity prediction not found.")
    return SeverityPredictionOut.model_validate(report.severity_prediction)


@router.get("/reports/{report_id}/decision", response_model=ModerationDecisionOut)
def get_report_decision(
    report_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> ModerationDecisionOut:
    report = get_report_by_id(db, report_id)
    if report is None or report.moderation_decision is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Moderation decision not found.")
    return ModerationDecisionOut.model_validate(report.moderation_decision)


@router.get("/evaluation")
def get_evaluation_summary(
    ml_service: MLOrchestratorService = Depends(get_ml_service),
    _: User = Depends(require_roles("admin", "moderator", "analyst")),
) -> Dict[str, Any]:
    return ml_service.get_system_evaluation_summary()
