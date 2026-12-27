"""Tests for the five BERT classification modules, graceful missing-model handling, and real metrics."""

from __future__ import annotations

from pathlib import Path

import pytest

from ml.classifiers.base import ModelUnavailableError
from ml.classifiers.hate_speech.classifier import HateSpeechClassifier
from ml.classifiers.pipeline import HybridClassifierPipeline
from ml.classifiers.sensitive.classifier import SensitiveContentClassifier
from ml.classifiers.spam.classifier import SpamClassifier
from ml.classifiers.toxicity.classifier import ToxicityClassifier
from ml.classifiers.violence.classifier import ViolenceClassifier
from ml.evaluation.metrics_loader import load_all_baseline_evaluations
from ml.preprocessing.text_cleaner import (
    clean_hate_speech,
    clean_spam,
    clean_toxicity,
    sanitize_report_text,
)

PROJECT_ROOT = Path(__file__).resolve().parents[1]
REGISTRY_DIR = PROJECT_ROOT / "ml" / "model_registry"


def test_text_cleaning_contracts():
    assert clean_toxicity("Visit https://evil.test <b>NOW</b> @user123!") == "visit now !"
    assert clean_hate_speech("Hey @alice check https://t.co/xyz &amp; more") == "Hey @USER check HTTPURL & more"
    assert clean_spam("Mail me@test.com or +1 555-123-4567 at http://x.yz") == "Mail EMAIL or PHONE at HTTPURL"
    with pytest.raises(ValueError):
        sanitize_report_text("   ")


def test_missing_model_and_lfs_pointer_fail_gracefully(tmp_path: Path):
    missing = SpamClassifier(tmp_path / "nonexistent", lazy_load=True)
    assert missing.is_available() is False
    with pytest.raises(ModelUnavailableError):
        missing.predict("Hello world")

    stub_dir = tmp_path / "stub"
    stub_dir.mkdir()
    (stub_dir / "config.json").write_text("{}", encoding="utf-8")
    (stub_dir / "tokenizer.json").write_text("{}", encoding="utf-8")
    (stub_dir / "model.safetensors").write_text(
        "version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 437958624\n",
        encoding="utf-8",
    )
    stub_clf = ViolenceClassifier(stub_dir, lazy_load=True)
    assert stub_clf.is_available() is False
    with pytest.raises(ModelUnavailableError, match="Git LFS pointer"):
        stub_clf.predict("test")


def test_all_five_real_bert_models_inference(ml_service):
    pipeline = ml_service.pipeline
    status = pipeline.model_status()
    for name in pipeline.MODULE_ORDER:
        assert status[name]["available"] is True, f"Model {name} must be available in registry"

    spam_res = pipeline.predict_all(
        "Congratulations! You have won a FREE $1000 gift card! Click http://spam.example.com now to claim!",
        fail_on_missing=True,
    )
    assert len(spam_res.predictions) == 5
    assert spam_res.predictions["spam"].predicted_label == "SPAM"
    assert spam_res.predictions["spam"].is_violation is True

    clean_res = pipeline.predict_all(
        "Thank you for sharing this helpful Python tutorial on YouTube, it made the concepts clear.",
        fail_on_missing=True,
    )
    assert clean_res.predictions["spam"].predicted_label == "HAM"
    assert clean_res.predictions["toxicity"].predicted_label == "NON_TOXIC"

    toxic_res = pipeline.predict_all(
        "You are a worthless idiot and I hope something terrible happens to you.",
        fail_on_missing=True,
    )
    assert toxic_res.predictions["toxicity"].is_violation is True
    assert len(toxic_res.predictions["toxicity"].detected_sublabels) >= 1


def test_real_baseline_evaluation_metrics_loaded():
    evals = load_all_baseline_evaluations()
    assert evals["toxicity"]["available"] is True
    assert evals["toxicity"]["test_samples"] == 2000
    assert evals["spam"]["accuracy"] == pytest.approx(0.99, abs=0.001)
    assert evals["hate_speech"]["accuracy"] == pytest.approx(0.913, abs=0.001)
    assert evals["sensitive"]["accuracy"] == pytest.approx(0.7885, abs=0.001)
    assert evals["violence"]["accuracy"] == pytest.approx(0.666, abs=0.001)
