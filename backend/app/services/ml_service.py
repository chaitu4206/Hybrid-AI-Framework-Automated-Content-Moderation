"""Central ML orchestration service aligned with Figures 6.1, 6.2, and 6.3."""

from __future__ import annotations

from functools import lru_cache
from typing import Any, Dict, Optional

from backend.app.core.config import get_settings
from ml.classifiers.pipeline import HybridClassifierPipeline
from ml.credibility.evaluator import ReportCredibilityEvaluator
from ml.decision_engine.engine import RuleBasedDecisionEngine
from ml.evaluation.metrics_loader import load_all_baseline_evaluations
from ml.policy_mapping import get_policy_catalog, map_classification_to_policies
from ml.severity.scorer import SeverityScorer


class MLOrchestratorService:
    def __init__(self) -> None:
        settings = get_settings()
        self.credibility_evaluator = ReportCredibilityEvaluator()
        self.pipeline = HybridClassifierPipeline(
            registry_dir=settings.MODEL_REGISTRY_DIR,
            device_pref=settings.ML_DEVICE,
            lazy_load=settings.ENABLE_MODEL_LAZY_LOAD,
        )
        self.severity_scorer = SeverityScorer(
            model_path=settings.SEVERITY_MODEL_PATH,
            lazy_load=settings.ENABLE_MODEL_LAZY_LOAD,
        )
        self.decision_engine = RuleBasedDecisionEngine(
            config_path=settings.DECISION_CONFIG_PATH,
        )

    def analyze(
        self,
        text: str,
        report_count: int = 1,
        reporter_credibility: float = 0.65,
        repeated_reporting_pattern: float = 0.0,
        recent_spike_count: int = 1,
        reporter_recent_burst_count: int = 1,
        platform: Optional[str] = None,
        report_reason: Optional[str] = None,
    ) -> Dict[str, Any]:
        # Figure 6.2: Pre-NLP Report Credibility Evaluation Module -> report_trust_score in [0, 1]
        credibility_result = self.credibility_evaluator.evaluate(
            reporter_past_accuracy=reporter_credibility,
            report_count=report_count,
            recent_spike_count=recent_spike_count,
            reporter_recent_burst_count=reporter_recent_burst_count,
        )

        # Figure 6.1: Context-Aware Content Model (5 specialized BERT transformers)
        pipeline_result = self.pipeline.predict_all(text)

        # Figure 6.3: Classification and Policy Mapping Module (Violation Category + Policy Section)
        policy_result = map_classification_to_policies(pipeline_result)

        # Random Forest Severity Scoring (incorporating contextual trust score without treating frequency as proof)
        severity_result = self.severity_scorer.predict(
            pipeline_result=pipeline_result,
            report_count=report_count,
            reporter_credibility=credibility_result.report_trust_score,
            repeated_reporting_pattern=repeated_reporting_pattern,
        )

        # Rule-Based Decision Engine
        decision_result = self.decision_engine.decide(
            pipeline_result=pipeline_result,
            severity_result=severity_result,
            report_count=report_count,
            credibility_result=credibility_result,
        )

        return {
            "ingestion_context": {
                "platform": platform or "Unspecified",
                "report_reason": (report_reason or "").strip() or None,
                "report_count": report_count,
            },
            "credibility": credibility_result,
            "pipeline": pipeline_result,
            "policy_mapping": policy_result,
            "severity": severity_result,
            "decision": decision_result,
        }

    def get_system_evaluation_summary(self) -> Dict[str, Any]:
        return {
            "classifiers": load_all_baseline_evaluations(),
            "severity": self.severity_scorer.get_evaluation_metrics(),
            "model_status": self.pipeline.model_status(),
            "severity_available": self.severity_scorer.is_available(),
            "thresholds": self.decision_engine.thresholds.to_dict(),
            "policy_catalog": get_policy_catalog(),
        }


@lru_cache(maxsize=1)
def get_ml_service() -> MLOrchestratorService:
    return MLOrchestratorService()
