"""Unit tests for Random Forest Severity Scoring and Rule-Based Decision Engine."""

from __future__ import annotations

from pathlib import Path

import pytest

from ml.classifiers.base import ClassifierPrediction
from ml.classifiers.pipeline import PipelineInferenceResult
from ml.decision_engine.engine import DecisionThresholds, RuleBasedDecisionEngine
from ml.severity.scorer import SeverityScorer

PROJECT_ROOT = Path(__file__).resolve().parents[1]
SEVERITY_MODEL_PATH = PROJECT_ROOT / "ml" / "severity" / "artifacts" / "severity_rf.joblib"


def _make_pipeline_result(
    *,
    tox_viol: bool = False,
    tox_conf: float = 0.90,
    tox_sublabels=None,
    tox_probs=None,
    hate_label: str = "NEITHER",
    hate_conf: float = 0.92,
    spam_viol: bool = False,
    spam_conf: float = 0.92,
    sens_viol: bool = False,
    sens_conf: float = 0.90,
    viol_viol: bool = False,
    viol_conf: float = 0.90,
    disagreement: float = 0.05,
    contextual_signal: bool = False,
) -> PipelineInferenceResult:
    sublabels = tox_sublabels or ([] if not tox_viol else ["toxic"])
    t_probs = tox_probs or (
        {"toxic": 0.05, "severe_toxic": 0.01, "obscene": 0.02, "threat": 0.01, "insult": 0.02, "identity_hate": 0.01}
        if not tox_viol
        else {"toxic": tox_conf, "severe_toxic": 0.1, "obscene": 0.2, "threat": 0.05, "insult": 0.3, "identity_hate": 0.05}
    )

    preds = {
        "toxicity": ClassifierPrediction(
            classifier_name="toxicity",
            predicted_label="TOXIC" if tox_viol else "NON_TOXIC",
            confidence=tox_conf,
            is_violation=tox_viol,
            probabilities=t_probs,
            detected_sublabels=sublabels,
        ),
        "hate_speech": ClassifierPrediction(
            classifier_name="hate_speech",
            predicted_label=hate_label,
            confidence=hate_conf,
            is_violation=hate_label in ("HATE_SPEECH", "OFFENSIVE_LANGUAGE"),
            probabilities={
                "hate_speech": hate_conf if hate_label == "HATE_SPEECH" else 0.04,
                "offensive_language": hate_conf if hate_label == "OFFENSIVE_LANGUAGE" else 0.04,
                "neither": hate_conf if hate_label == "NEITHER" else 0.04,
            },
        ),
        "spam": ClassifierPrediction(
            classifier_name="spam",
            predicted_label="SPAM" if spam_viol else "HAM",
            confidence=spam_conf,
            is_violation=spam_viol,
            probabilities={"ham": 1.0 - spam_conf if spam_viol else spam_conf, "spam": spam_conf if spam_viol else 1.0 - spam_conf},
        ),
        "sensitive": ClassifierPrediction(
            classifier_name="sensitive",
            predicted_label="SENSITIVE" if sens_viol else "NOT_SENSITIVE",
            confidence=sens_conf,
            is_violation=sens_viol,
            probabilities={"not_sensitive": 1.0 - sens_conf if sens_viol else sens_conf, "sensitive": sens_conf if sens_viol else 1.0 - sens_conf},
        ),
        "violence": ClassifierPrediction(
            classifier_name="violence",
            predicted_label="VIOLENCE" if viol_viol else "NOT_VIOLENCE",
            confidence=viol_conf,
            is_violation=viol_viol,
            probabilities={"not_violence": 1.0 - viol_conf if viol_viol else viol_conf, "violence": viol_conf if viol_viol else 1.0 - viol_conf},
        ),
    }
    active = [k for k, v in preds.items() if v.is_violation]
    v_confs = [preds[k].confidence for k in active]
    all_confs = [v.confidence for v in preds.values()]
    return PipelineInferenceResult(
        sanitized_text="sample text",
        predictions=preds,
        errors={},
        active_violations=active,
        violation_count=len(active),
        max_violation_confidence=max(v_confs) if v_confs else 0.0,
        min_violation_confidence=min(v_confs) if v_confs else 0.0,
        mean_confidence=sum(all_confs) / len(all_confs),
        disagreement_score=disagreement,
        contextual_discussion_signal=contextual_signal,
        total_latency_ms=12.0,
    )


def test_severity_contextual_non_proof_invariant():
    scorer = SeverityScorer(SEVERITY_MODEL_PATH, lazy_load=False)
    clean = _make_pipeline_result()
    # Even with 40 reports and 0.99 credibility, clean AI outputs must remain Low severity
    sev = scorer.predict(clean, report_count=40, reporter_credibility=0.99, repeated_reporting_pattern=1.0)
    assert sev.severity_level == "Low"
    assert sev.severity_score <= 0.35


def test_decision_engine_allow_warn_remove_escalate():
    scorer = SeverityScorer(SEVERITY_MODEL_PATH, lazy_load=False)
    engine = RuleBasedDecisionEngine(thresholds=DecisionThresholds())

    # 1. Clean -> ALLOW
    clean = _make_pipeline_result()
    d_allow = engine.decide(clean, scorer.predict(clean), report_count=1)
    assert d_allow.recommended_action == "ALLOW"
    assert d_allow.requires_human_review is False

    # 2. Clean with high report volume -> ESCALATE (never REMOVE/WARN!)
    d_mass = engine.decide(clean, scorer.predict(clean, report_count=10), report_count=10)
    assert d_mass.recommended_action == "ESCALATE"
    assert "contextual_high_report_volume" in d_mass.review_triggers

    # 3. Moderate spam -> WARN
    spam = _make_pipeline_result(spam_viol=True, spam_conf=0.78, disagreement=0.25)
    d_warn = engine.decide(spam, scorer.predict(spam))
    assert d_warn.recommended_action == "WARN"

    # 4. High-confidence severe threat + violence -> REMOVE
    severe = _make_pipeline_result(
        tox_viol=True,
        tox_conf=0.95,
        tox_sublabels=["toxic", "severe_toxic", "threat"],
        tox_probs={"toxic": 0.95, "severe_toxic": 0.91, "obscene": 0.6, "threat": 0.94, "insult": 0.85, "identity_hate": 0.2},
        viol_viol=True,
        viol_conf=0.93,
        disagreement=0.30,
    )
    d_remove = engine.decide(severe, scorer.predict(severe))
    assert d_remove.recommended_action == "REMOVE"

    # 5. Low-confidence violation -> NEVER auto-remove -> ESCALATE
    uncertain = _make_pipeline_result(
        tox_viol=True,
        tox_conf=0.52,
        tox_sublabels=["threat"],
        tox_probs={"toxic": 0.4, "severe_toxic": 0.2, "obscene": 0.1, "threat": 0.52, "insult": 0.2, "identity_hate": 0.1},
        disagreement=0.20,
    )
    d_low = engine.decide(uncertain, scorer.predict(uncertain))
    assert d_low.recommended_action == "ESCALATE"
    assert d_low.requires_human_review is True

    # 6. Contextual news/educational violence -> ESCALATE
    news = _make_pipeline_result(viol_viol=True, viol_conf=0.91, disagreement=0.20, contextual_signal=True)
    d_ctx = engine.decide(news, scorer.predict(news))
    assert d_ctx.recommended_action == "ESCALATE"
    assert "contextual_interpretation" in d_ctx.review_triggers
