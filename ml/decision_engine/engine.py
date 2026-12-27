"""Rule-based Decision Engine combining 5 BERT classifiers and Random Forest severity."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
import json
from pathlib import Path
from typing import Any, Dict, List, Optional

from ml.classifiers.pipeline import PipelineInferenceResult
from ml.severity.scorer import SeverityPredictionResult


VALID_ACTIONS = ("ALLOW", "WARN", "REMOVE", "ESCALATE")


@dataclass
class DecisionThresholds:
    low_confidence_threshold: float = 0.65
    warn_confidence_threshold: float = 0.65
    auto_remove_confidence_threshold: float = 0.85
    disagreement_escalation_threshold: float = 0.55
    high_report_volume_escalation: int = 5
    contextual_review_categories: List[str] = field(
        default_factory=lambda: ["violence", "sensitive", "hate_speech"]
    )
    severe_auto_remove_categories: List[str] = field(
        default_factory=lambda: ["severe_toxic", "threat", "violence", "hate_speech"]
    )

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

    @classmethod
    def from_file(cls, path: Path | str) -> "DecisionThresholds":
        p = Path(path)
        if not p.exists():
            return cls()
        data = json.loads(p.read_text(encoding="utf-8"))
        return cls(**data)

    def save(self, path: Path | str) -> None:
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(self.to_dict(), indent=2), encoding="utf-8")


@dataclass
class ModerationDecisionOutput:
    recommended_action: str
    requires_human_review: bool
    review_triggers: List[str]
    reasons: List[str]
    explanation_text: str
    confidence_summary: float
    thresholds_snapshot: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)


class RuleBasedDecisionEngine:
    """Deterministic, auditable rule-based moderation decision engine."""

    def __init__(self, config_path: Optional[Path | str] = None, thresholds: Optional[DecisionThresholds] = None) -> None:
        self.config_path = Path(config_path) if config_path else None
        if thresholds is not None:
            self.thresholds = thresholds
        elif self.config_path and self.config_path.exists():
            self.thresholds = DecisionThresholds.from_file(self.config_path)
        else:
            self.thresholds = DecisionThresholds()

    def reload(self) -> None:
        if self.config_path and self.config_path.exists():
            self.thresholds = DecisionThresholds.from_file(self.config_path)

    def update_thresholds(self, updates: Dict[str, Any]) -> DecisionThresholds:
        current = self.thresholds.to_dict()
        for key, value in updates.items():
            if key in current and value is not None:
                current[key] = value
        # Validate monotonic threshold bounds
        if current["auto_remove_confidence_threshold"] < current["low_confidence_threshold"]:
            raise ValueError(
                "auto_remove_confidence_threshold cannot be lower than low_confidence_threshold."
            )
        self.thresholds = DecisionThresholds(**current)
        if self.config_path:
            self.thresholds.save(self.config_path)
        return self.thresholds

    def decide(
        self,
        pipeline_result: PipelineInferenceResult,
        severity_result: SeverityPredictionResult,
        report_count: int = 1,
        credibility_result: Optional[Any] = None,
    ) -> ModerationDecisionOutput:
        th = self.thresholds
        reasons: List[str] = []
        review_triggers: List[str] = []

        if credibility_result is not None and (
            getattr(credibility_result, "brigading_detected", False)
            or getattr(credibility_result, "mass_report_detected", False)
        ):
            reasons.append(
                f"Credibility Check: report_trust_score={credibility_result.report_trust_score:.2f} "
                f"({credibility_result.credibility_tier})."
            )

        preds = pipeline_result.predictions
        active = pipeline_result.active_violations
        v_count = pipeline_result.violation_count
        max_v_conf = pipeline_result.max_violation_confidence
        min_v_conf = pipeline_result.min_violation_confidence
        sev_level = severity_result.severity_level

        # Identify severe sublabels from toxicity + severe modules
        tox_pred = preds.get("toxicity")
        tox_sublabels = tox_pred.detected_sublabels if tox_pred else []
        severe_signals: List[str] = []
        for sub in tox_sublabels:
            if sub in th.severe_auto_remove_categories:
                severe_signals.append(f"toxicity:{sub} ({tox_pred.probabilities[sub]:.2f})")
        for mod in ("violence", "hate_speech"):
            if mod in preds and preds[mod].is_violation:
                if mod == "hate_speech" and preds[mod].predicted_label != "HATE_SPEECH":
                    continue
                severe_signals.append(f"{mod} ({preds[mod].confidence:.2f})")

        # 1. Clean AI signals (no violation detected across the 5 classifiers)
        if v_count == 0:
            # Only escalate clean predictions if a core safety classifier (toxicity, hate_speech,
            # sensitive) is genuinely low-confidence, or if spam/violence is dead-center (~0.50-0.52).
            borderline = [
                f"{name} ({pred.confidence:.2f})"
                for name, pred in preds.items()
                if pred.confidence < th.low_confidence_threshold
                and not (name in ("violence", "spam") and pred.confidence >= 0.52)
            ]
            if borderline:
                review_triggers.append("low_confidence")
                reasons.append(
                    "No explicit violation flagged, but classifier confidence is below threshold: "
                    + ", ".join(borderline)
                    + "."
                )
                return self._build(
                    action="ESCALATE",
                    requires_human_review=True,
                    review_triggers=review_triggers,
                    reasons=reasons,
                    confidence_summary=pipeline_result.mean_confidence,
                )

            if (
                report_count >= th.high_report_volume_escalation
                or (credibility_result is not None and getattr(credibility_result, "brigading_detected", False))
            ):
                review_triggers.append("contextual_high_report_volume")
                if credibility_result is not None and getattr(credibility_result, "brigading_detected", False):
                    review_triggers.append("suspected_brigading")
                reasons.append(
                    f"All active classifiers scored non-violating (mean confidence {pipeline_result.mean_confidence:.2f}), "
                    f"but content accumulated {report_count} report(s) / spike patterns. Escalated for contextual verification "
                    "without auto-penalizing based on report volume alone."
                )
                return self._build(
                    action="ESCALATE",
                    requires_human_review=True,
                    review_triggers=review_triggers,
                    reasons=reasons,
                    confidence_summary=pipeline_result.mean_confidence,
                )

            reasons.append(
                f"All {len(preds)} AI classification modules found no policy violation "
                f"(mean confidence {pipeline_result.mean_confidence:.2f}; severity {sev_level})."
            )
            return self._build(
                action="ALLOW",
                requires_human_review=False,
                review_triggers=[],
                reasons=reasons,
                confidence_summary=pipeline_result.mean_confidence,
            )

        # 2. Violation(s) detected: gather diagnostic triggers
        reasons.append(
            f"Detected {v_count} violation signal(s): {', '.join(active)} "
            f"(max violation confidence {max_v_conf:.2f}, RF severity {sev_level} [{severity_result.severity_score:.2f}])."
        )

        # Low-confidence guard: NEVER auto-remove on low confidence.
        # Escalate only if the PRIMARY/strongest violation itself is low-confidence (not because a
        # secondary noisy module happened to have lower confidence while primary was > 0.90).
        if max_v_conf < th.low_confidence_threshold:
            review_triggers.append("low_confidence")
            reasons.append(
                f"Primary violation confidence ({max_v_conf:.2f}) is below low-confidence threshold "
                f"({th.low_confidence_threshold:.2f}); automatic action blocked."
            )

        # Classifier disagreement guard
        if pipeline_result.disagreement_score >= th.disagreement_escalation_threshold:
            review_triggers.append("classifier_disagreement")
            reasons.append(
                f"Cross-classifier disagreement score ({pipeline_result.disagreement_score:.2f}) "
                f"meets escalation threshold ({th.disagreement_escalation_threshold:.2f})."
            )

        # Contextual nuance guard (news/educational/discussion vs actual threats)
        contextual_hit = any(cat in active for cat in th.contextual_review_categories)
        if pipeline_result.contextual_discussion_signal and contextual_hit:
            review_triggers.append("contextual_interpretation")
            reasons.append(
                "Text contains news, academic, or discussion context markers alongside "
                "sensitive/violence/hate signals; routed for human contextual review."
            )

        # High-severity guard when not ultra-high confidence
        if sev_level == "High" and max_v_conf < th.auto_remove_confidence_threshold:
            review_triggers.append("high_severity_uncertain")
            reasons.append(
                f"Random Forest predicted High severity, while max confidence ({max_v_conf:.2f}) "
                f"is below auto-remove threshold ({th.auto_remove_confidence_threshold:.2f})."
            )

        # Route to ESCALATE if any human-in-the-loop trigger fired
        if review_triggers:
            return self._build(
                action="ESCALATE",
                requires_human_review=True,
                review_triggers=review_triggers,
                reasons=reasons,
                confidence_summary=max_v_conf,
            )

        # 3. High-confidence severe violation -> REMOVE
        # Trigger REMOVE when confidence >= auto_remove_threshold AND either:
        #   - RF severity is High with severe harm signals or >= 2 strong violations, OR
        #   - Explicit severe category (severe_toxic, threat, violence, hate_speech) crossed auto-remove threshold.
        if max_v_conf >= th.auto_remove_confidence_threshold and (
            len(severe_signals) > 0
            or (sev_level == "High" and v_count >= 3)
        ):
            reasons.append(
                f"High-confidence policy breach ({max_v_conf:.2f} >= {th.auto_remove_confidence_threshold:.2f}) "
                f"with severity={sev_level}"
                + (f" and severe signal(s): {', '.join(severe_signals)}." if severe_signals else ".")
            )
            return self._build(
                action="REMOVE",
                requires_human_review=False,
                review_triggers=[],
                reasons=reasons,
                confidence_summary=max_v_conf,
            )

        # 4. Sensitive-only content without severe toxicity/violence -> ESCALATE for nuance
        if active == ["sensitive"] and max_v_conf < th.auto_remove_confidence_threshold:
            review_triggers.append("contextual_interpretation")
            reasons.append("Sensitive content flagged without explicit toxicity/violence; escalated for human review.")
            return self._build(
                action="ESCALATE",
                requires_human_review=True,
                review_triggers=review_triggers,
                reasons=reasons,
                confidence_summary=max_v_conf,
            )

        # 5. Moderate violation (e.g., spam, offensive language, mild/non-severe toxicity) -> WARN
        reasons.append(
            f"Moderate violation meets warning policy (confidence {max_v_conf:.2f} >= {th.warn_confidence_threshold:.2f}, "
            f"severity {sev_level}); recommending WARN."
        )
        return self._build(
            action="WARN",
            requires_human_review=False,
            review_triggers=[],
            reasons=reasons,
            confidence_summary=max_v_conf,
        )

    def _build(
        self,
        action: str,
        requires_human_review: bool,
        review_triggers: List[str],
        reasons: List[str],
        confidence_summary: float,
    ) -> ModerationDecisionOutput:
        explanation = f"Action={action}. " + " ".join(reasons)
        return ModerationDecisionOutput(
            recommended_action=action,
            requires_human_review=requires_human_review,
            review_triggers=review_triggers,
            reasons=reasons,
            explanation_text=explanation,
            confidence_summary=round(float(confidence_summary), 4),
            thresholds_snapshot=self.thresholds.to_dict(),
        )
