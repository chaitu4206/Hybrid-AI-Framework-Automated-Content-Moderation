"""Unified five-classifier inference pipeline."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from pathlib import Path
import re
import time
from typing import Any, Dict, List, Optional

from ml.classifiers.base import ClassifierPrediction, ModelUnavailableError
from ml.classifiers.hate_speech.classifier import HateSpeechClassifier
from ml.classifiers.sensitive.classifier import SensitiveContentClassifier
from ml.classifiers.spam.classifier import SpamClassifier
from ml.classifiers.toxicity.classifier import ToxicityClassifier
from ml.classifiers.violence.classifier import ViolenceClassifier
from ml.preprocessing.text_cleaner import sanitize_report_text


_CONTEXTUAL_DISCUSSION_RE = re.compile(
    r"\b(news|report|reported|journalist|article|history|historical|study|research|"
    r"educational|documentary|awareness|prevent|prevention|condemn|discussed)\b",
    re.IGNORECASE,
)


@dataclass
class PipelineInferenceResult:
    sanitized_text: str
    predictions: Dict[str, ClassifierPrediction]
    errors: Dict[str, str]
    active_violations: List[str]
    violation_count: int
    max_violation_confidence: float
    min_violation_confidence: float
    mean_confidence: float
    disagreement_score: float
    contextual_discussion_signal: bool
    total_latency_ms: float

    def to_dict(self) -> Dict[str, Any]:
        return {
            "sanitized_text": self.sanitized_text,
            "predictions": {k: v.to_dict() for k, v in self.predictions.items()},
            "errors": self.errors,
            "active_violations": self.active_violations,
            "violation_count": self.violation_count,
            "max_violation_confidence": self.max_violation_confidence,
            "min_violation_confidence": self.min_violation_confidence,
            "mean_confidence": self.mean_confidence,
            "disagreement_score": self.disagreement_score,
            "contextual_discussion_signal": self.contextual_discussion_signal,
            "total_latency_ms": self.total_latency_ms,
        }


class HybridClassifierPipeline:
    """Orchestrates all five specialized BERT classification modules."""

    MODULE_ORDER = ("toxicity", "hate_speech", "spam", "sensitive", "violence")

    def __init__(
        self,
        registry_dir: Path | str,
        device_pref: str = "auto",
        lazy_load: bool = True,
        classifiers: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.registry_dir = Path(registry_dir)
        self.device_pref = device_pref

        if classifiers is not None:
            self.classifiers = classifiers
        else:
            self.classifiers = {
                "toxicity": ToxicityClassifier(
                    self.registry_dir / "toxicity",
                    device_pref=device_pref,
                    lazy_load=lazy_load,
                ),
                "hate_speech": HateSpeechClassifier(
                    self.registry_dir / "hate_speech",
                    device_pref=device_pref,
                    lazy_load=lazy_load,
                ),
                "spam": SpamClassifier(
                    self.registry_dir / "spam",
                    device_pref=device_pref,
                    lazy_load=lazy_load,
                ),
                "sensitive": SensitiveContentClassifier(
                    self.registry_dir / "sensitive",
                    device_pref=device_pref,
                    lazy_load=lazy_load,
                ),
                "violence": ViolenceClassifier(
                    self.registry_dir / "violence",
                    device_pref=device_pref,
                    lazy_load=lazy_load,
                ),
            }

    def model_status(self) -> Dict[str, Dict[str, Any]]:
        status: Dict[str, Dict[str, Any]] = {}
        for name in self.MODULE_ORDER:
            clf = self.classifiers[name]
            status[name] = {
                "available": clf.is_available(),
                "loaded": getattr(clf, "is_loaded", False),
                "version": getattr(clf, "model_version", "unknown"),
                "model_dir": str(getattr(clf, "model_dir", "")),
            }
        return status

    def reload_module(self, module_name: str, model_dir: Path | str, model_version: str) -> None:
        if module_name not in self.MODULE_ORDER:
            raise ValueError(f"Unknown module '{module_name}'")
        mapping = {
            "toxicity": ToxicityClassifier,
            "hate_speech": HateSpeechClassifier,
            "spam": SpamClassifier,
            "sensitive": SensitiveContentClassifier,
            "violence": ViolenceClassifier,
        }
        cls = mapping[module_name]
        self.classifiers[module_name] = cls(
            model_dir=model_dir,
            device_pref=self.device_pref,
            lazy_load=False,
            model_version=model_version,
        )

    def predict_all(self, text: str, fail_on_missing: bool = False) -> PipelineInferenceResult:
        sanitized = sanitize_report_text(text)
        start = time.perf_counter()

        predictions: Dict[str, ClassifierPrediction] = {}
        errors: Dict[str, str] = {}

        for name in self.MODULE_ORDER:
            clf = self.classifiers[name]
            try:
                predictions[name] = clf.predict(sanitized)
            except ModelUnavailableError as exc:
                if fail_on_missing:
                    raise
                errors[name] = str(exc)

        if not predictions and errors:
            raise ModelUnavailableError(
                "No classification models are available. Errors: " + "; ".join(f"{k}: {v}" for k, v in errors.items())
            )

        # Ignore near-chance (coin-flip < 0.60) softmax flags from binary classifiers
        # so weak noise never overrides strong clean consensus across the other models.
        active_violations = []
        for name, pred in predictions.items():
            if not pred.is_violation:
                continue
            if name in ("spam", "sensitive", "violence") and pred.confidence < 0.60:
                continue
            active_violations.append(name)

        violation_confidences = [predictions[name].confidence for name in active_violations]
        all_confidences = [pred.confidence for pred in predictions.values()]

        # Compute genuine semantic conflict / uncertainty rather than penalizing orthogonal categories
        # (e.g., SPAM=1.0 with TOXIC=0.0 is consistent, whereas VIOLENCE/HATE_SPEECH firing alone
        # at low confidence while toxicity & sensitive are strongly clean indicates ambiguity).
        n_total = len(predictions)
        n_viol = len(active_violations)

        conflict_penalty = 0.0
        tox_pred = predictions.get("toxicity")
        hate_pred = predictions.get("hate_speech")
        viol_pred = predictions.get("violence")
        sens_pred = predictions.get("sensitive")

        if hate_pred and hate_pred.predicted_label == "HATE_SPEECH" and tox_pred and not tox_pred.is_violation:
            conflict_penalty += 0.35
        if viol_pred and "violence" in active_violations and tox_pred and not tox_pred.is_violation and sens_pred and "sensitive" not in active_violations:
            conflict_penalty += 0.35

        # Uncertainty focuses on predictions that are genuinely borderline (0.50 - 0.72),
        # excluding known noisy near-0.50 violence output when all other models are confident clean.
        borderline_scores = []
        for name, p in predictions.items():
            if name == "violence" and n_viol == 0 and p.confidence < 0.60:
                continue
            if p.confidence < 0.72:
                borderline_scores.append(max(0.0, (0.72 - p.confidence) / 0.22))
        uncertainty_factor = (sum(borderline_scores) / max(1, len(predictions))) if borderline_scores else 0.0

        disagreement_score = round(min(1.0, conflict_penalty + 0.65 * uncertainty_factor), 4)

        contextual_discussion_signal = bool(_CONTEXTUAL_DISCUSSION_RE.search(sanitized))
        total_latency_ms = round((time.perf_counter() - start) * 1000.0, 2)

        return PipelineInferenceResult(
            sanitized_text=sanitized,
            predictions=predictions,
            errors=errors,
            active_violations=active_violations,
            violation_count=n_viol,
            max_violation_confidence=round(max(violation_confidences), 6) if violation_confidences else 0.0,
            min_violation_confidence=round(min(violation_confidences), 6) if violation_confidences else 0.0,
            mean_confidence=round(sum(all_confidences) / len(all_confidences), 6) if all_confidences else 0.0,
            disagreement_score=disagreement_score,
            contextual_discussion_signal=contextual_discussion_signal,
            total_latency_ms=total_latency_ms,
        )
