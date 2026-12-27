"""Inference wrapper for the Random Forest severity scoring model."""

from __future__ import annotations

from dataclasses import asdict, dataclass
import json
from pathlib import Path
from typing import Any, Dict, Optional

import joblib

from ml.classifiers.base import ModelUnavailableError
from ml.classifiers.pipeline import PipelineInferenceResult
from ml.severity.features import (
    SEVERITY_CLASSES,
    extract_severity_features,
    features_dict_to_array,
)


@dataclass
class SeverityPredictionResult:
    severity_level: str
    severity_score: float
    probabilities: Dict[str, float]
    features: Dict[str, float]
    contextual_guard_applied: bool
    model_version: str = "severity-rf-v1"

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class SeverityScorer:
    """Loads the trained Random Forest pipeline and scores report severity."""

    def __init__(
        self,
        model_path: Path | str,
        metrics_path: Optional[Path | str] = None,
        lazy_load: bool = True,
        model_version: str = "severity-rf-v1",
    ) -> None:
        self.model_path = Path(model_path)
        self.metrics_path = Path(metrics_path) if metrics_path else self.model_path.parent / "evaluation_metrics.json"
        self.model_version = model_version
        self._pipeline = None
        if not lazy_load:
            self.load()

    def is_available(self) -> bool:
        return self.model_path.exists()

    def load(self) -> None:
        if self._pipeline is not None:
            return
        if not self.model_path.exists():
            raise ModelUnavailableError(
                f"Severity Random Forest model not found at {self.model_path}. "
                "Run 'python -m ml.severity.train_severity' first."
            )
        self._pipeline = joblib.load(self.model_path)

    def get_evaluation_metrics(self) -> Dict[str, Any]:
        if not self.metrics_path.exists():
            return {"available": False, "error": f"Metrics file not found at {self.metrics_path}"}
        return json.loads(self.metrics_path.read_text(encoding="utf-8"))

    def predict(
        self,
        pipeline_result: PipelineInferenceResult,
        report_count: int = 1,
        reporter_credibility: float = 0.5,
        repeated_reporting_pattern: float = 0.0,
    ) -> SeverityPredictionResult:
        self.load()
        features = extract_severity_features(
            pipeline_result=pipeline_result,
            report_count=report_count,
            reporter_credibility=reporter_credibility,
            repeated_reporting_pattern=repeated_reporting_pattern,
        )
        X = features_dict_to_array(features)
        probs_arr = self._pipeline.predict_proba(X)[0]
        pred_idx = int(probs_arr.argmax())

        probabilities = {
            "Low": round(float(probs_arr[0]), 6),
            "Medium": round(float(probs_arr[1]), 6),
            "High": round(float(probs_arr[2]), 6),
        }
        severity_level = SEVERITY_CLASSES[pred_idx]
        severity_score = round(
            0.15 * probabilities["Low"] + 0.55 * probabilities["Medium"] + 1.0 * probabilities["High"],
            4,
        )

        # Policy guardrail: reporter frequency/credibility alone must never escalate clean content.
        contextual_guard_applied = False
        max_raw_risk = max(
            features["toxicity_max_prob"],
            features["hate_speech_prob"],
            features["offensive_language_prob"],
            features["spam_prob"],
            features["sensitive_prob"],
            features["violence_prob"],
        )
        if pipeline_result.violation_count == 0 and max_raw_risk < 0.40 and severity_level != "Low":
            severity_level = "Low"
            severity_score = min(severity_score, 0.25)
            contextual_guard_applied = True

        return SeverityPredictionResult(
            severity_level=severity_level,
            severity_score=severity_score,
            probabilities=probabilities,
            features=features,
            contextual_guard_applied=contextual_guard_applied,
            model_version=self.model_version,
        )
