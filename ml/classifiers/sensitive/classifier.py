"""Module 4: BERT Sensitive Content Detection Classifier (cardiffnlp/x_sensitive)."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional

import torch

from ml.classifiers.base import BaseBertClassifier, ClassifierPrediction
from ml.preprocessing.text_cleaner import clean_sensitive

SENSITIVE_LABELS: Dict[int, str] = {
    0: "NOT_SENSITIVE",
    1: "SENSITIVE",
}


class SensitiveContentClassifier(BaseBertClassifier):
    classifier_name = "sensitive"
    default_version = "sensitive-bert-v1"
    max_length = 128

    def __init__(
        self,
        model_dir: Path | str,
        device_pref: str = "auto",
        lazy_load: bool = True,
        model_version: Optional[str] = None,
    ) -> None:
        super().__init__(
            model_dir=model_dir,
            cleaner=clean_sensitive,
            device_pref=device_pref,
            lazy_load=lazy_load,
            model_version=model_version,
        )

    def _predict_impl(self, text: str) -> ClassifierPrediction:
        logits = self._encode_and_infer(text)
        probs = torch.softmax(logits, dim=-1).numpy()
        pred_idx = int(probs.argmax())
        predicted_label = SENSITIVE_LABELS[pred_idx]
        confidence = float(probs[pred_idx])
        probabilities = {
            "not_sensitive": round(float(probs[0]), 6),
            "sensitive": round(float(probs[1]), 6),
        }
        return ClassifierPrediction(
            classifier_name=self.classifier_name,
            predicted_label=predicted_label,
            confidence=round(confidence, 6),
            is_violation=(pred_idx == 1),
            probabilities=probabilities,
        )
