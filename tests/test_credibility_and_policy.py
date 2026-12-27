"""Unit tests for Pre-NLP Report Credibility Evaluation (Figure 6.2) and Policy Mapping (Figure 6.3)."""

from __future__ import annotations

from ml.classifiers.base import ClassifierPrediction
from ml.classifiers.pipeline import PipelineInferenceResult
from ml.credibility.evaluator import ReportCredibilityEvaluator
from ml.policy_mapping import get_policy_catalog, map_classification_to_policies


def _make_pred(name: str, label: str, conf: float, viol: bool, probs: dict, sublabels=None):
    return ClassifierPrediction(
        classifier_name=name,
        predicted_label=label,
        confidence=conf,
        is_violation=viol,
        probabilities=probs,
        detected_sublabels=sublabels or [],
        thresholds={},
        model_version="test-v1",
        latency_ms=1.0,
    )


def test_credibility_evaluator_outputs_bounded_score_and_flags_brigading():
    evaluator = ReportCredibilityEvaluator()

    # Normal high-accuracy reporter
    clean = evaluator.evaluate(
        reporter_past_accuracy=0.90,
        report_count=1,
        recent_spike_count=1,
        reporter_recent_burst_count=1,
    )
    assert 0.0 <= clean.report_trust_score <= 1.0
    assert clean.report_trust_score >= 0.80
    assert clean.mass_report_detected is False
    assert clean.brigading_detected is False

    # Brigading spike + mass reporting
    brigaded = evaluator.evaluate(
        reporter_past_accuracy=0.35,
        report_count=8,
        recent_spike_count=6,
        reporter_recent_burst_count=6,
    )
    assert 0.0 <= brigaded.report_trust_score <= 1.0
    assert brigaded.mass_report_detected is True
    assert brigaded.brigading_detected is True
    assert brigaded.report_trust_score < clean.report_trust_score


def test_policy_mapping_assigns_violation_category_and_policy_section():
    catalog = get_policy_catalog()
    assert any(entry["policy_section"] == "Policy §3.1" for entry in catalog)

    spam_pipe = PipelineInferenceResult(
        sanitized_text="free cash giveaway",
        predictions={
            "toxicity": _make_pred("toxicity", "clean", 0.95, False, {"toxic": 0.02}),
            "hate_speech": _make_pred("hate_speech", "NEITHER", 0.94, False, {"neither": 0.94}),
            "spam": _make_pred("spam", "SPAM", 0.98, True, {"spam": 0.98, "ham": 0.02}),
            "sensitive": _make_pred("sensitive", "NON_SENSITIVE", 0.92, False, {"sensitive": 0.08}),
            "violence": _make_pred("violence", "NON_VIOLENT", 0.95, False, {"violence": 0.05}),
        },
        errors={},
        active_violations=["spam"],
        violation_count=1,
        max_violation_confidence=0.98,
        min_violation_confidence=0.98,
        mean_confidence=0.95,
        disagreement_score=0.20,
        contextual_discussion_signal=False,
        total_latency_ms=5.0,
    )
    pol = map_classification_to_policies(spam_pipe)
    assert pol.primary_policy_section == "Policy §3.1"
    assert pol.primary_violation_category == "spam"
    assert len(pol.mapped_policies) == 1
