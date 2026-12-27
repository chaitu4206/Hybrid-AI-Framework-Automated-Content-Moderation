"""Feature extraction for the Random Forest severity scoring model."""

from __future__ import annotations

import math
from typing import Any, Dict, List

import numpy as np

from ml.classifiers.pipeline import PipelineInferenceResult


SEVERITY_CLASSES = {0: "Low", 1: "Medium", 2: "High"}
SEVERITY_NAME_TO_ID = {"Low": 0, "Medium": 1, "High": 2}

SEVERITY_FEATURE_NAMES: List[str] = [
    "toxicity_max_prob",
    "toxicity_severe_prob",
    "toxicity_threat_prob",
    "toxicity_identity_hate_prob",
    "toxicity_sublabel_count",
    "hate_speech_prob",
    "offensive_language_prob",
    "spam_prob",
    "sensitive_prob",
    "violence_prob",
    "detected_violation_count",
    "max_violation_confidence",
    "disagreement_score",
    # Contextual signals (never standalone proof of harm)
    "report_count_log",
    "reporter_credibility",
    "repeated_reporting_pattern",
]


def extract_severity_features(
    pipeline_result: PipelineInferenceResult,
    report_count: int = 1,
    reporter_credibility: float = 0.5,
    repeated_reporting_pattern: float = 0.0,
) -> Dict[str, float]:
    """Build deterministic numeric feature dictionary from classifier outputs and report context."""
    preds = pipeline_result.predictions

    tox = preds.get("toxicity")
    tox_probs = tox.probabilities if tox else {}
    tox_max = max(tox_probs.values()) if tox_probs else 0.0
    tox_severe = float(tox_probs.get("severe_toxic", 0.0))
    tox_threat = float(tox_probs.get("threat", 0.0))
    tox_identity = float(tox_probs.get("identity_hate", 0.0))
    tox_sublabels = float(len(tox.detected_sublabels)) if tox else 0.0

    hate = preds.get("hate_speech")
    hate_probs = hate.probabilities if hate else {}
    hate_prob = float(hate_probs.get("hate_speech", 0.0))
    offensive_prob = float(hate_probs.get("offensive_language", 0.0))

    spam = preds.get("spam")
    spam_prob = float(spam.probabilities.get("spam", 0.0)) if spam else 0.0

    sens = preds.get("sensitive")
    sens_prob = float(sens.probabilities.get("sensitive", 0.0)) if sens else 0.0

    viol = preds.get("violence")
    viol_prob = float(viol.probabilities.get("violence", 0.0)) if viol else 0.0

    safe_report_count = max(1, int(report_count))
    safe_credibility = max(0.0, min(1.0, float(reporter_credibility)))
    safe_repeated = max(0.0, min(1.0, float(repeated_reporting_pattern)))

    return {
        "toxicity_max_prob": round(float(tox_max), 6),
        "toxicity_severe_prob": round(tox_severe, 6),
        "toxicity_threat_prob": round(tox_threat, 6),
        "toxicity_identity_hate_prob": round(tox_identity, 6),
        "toxicity_sublabel_count": tox_sublabels,
        "hate_speech_prob": round(hate_prob, 6),
        "offensive_language_prob": round(offensive_prob, 6),
        "spam_prob": round(spam_prob, 6),
        "sensitive_prob": round(sens_prob, 6),
        "violence_prob": round(viol_prob, 6),
        "detected_violation_count": float(pipeline_result.violation_count),
        "max_violation_confidence": round(float(pipeline_result.max_violation_confidence), 6),
        "disagreement_score": round(float(pipeline_result.disagreement_score), 6),
        "report_count_log": round(math.log1p(safe_report_count), 6),
        "reporter_credibility": round(safe_credibility, 6),
        "repeated_reporting_pattern": round(safe_repeated, 6),
    }


def features_dict_to_array(feature_dict: Dict[str, float]) -> np.ndarray:
    return np.array([[float(feature_dict[name]) for name in SEVERITY_FEATURE_NAMES]], dtype=np.float64)
