"""Module 3: BERT Spam Detection Classifier (UCI SMS Spam Collection)."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional

import torch

from ml.classifiers.base import BaseBertClassifier, ClassifierPrediction
from ml.preprocessing.text_cleaner import clean_spam

SPAM_LABELS: Dict[int, str] = {
    0: "HAM",
    1: "SPAM",
}


class SpamClassifier(BaseBertClassifier):
    classifier_name = "spam"
    default_version = "spam-bert-v1"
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
            cleaner=clean_spam,
            device_pref=device_pref,
            lazy_load=lazy_load,
            model_version=model_version,
        )

    def _predict_impl(self, text: str) -> ClassifierPrediction:
        logits = self._encode_and_infer(text)
        probs = torch.softmax(logits, dim=-1).numpy()
        pred_idx = int(probs.argmax())
        predicted_label = SPAM_LABELS[pred_idx]
        confidence = float(probs[pred_idx])
        probabilities = {
            "ham": round(float(probs[0]), 6),
            "spam": round(float(probs[1]), 6),
        }
        return ClassifierPrediction(
            classifier_name=self.classifier_name,
            predicted_label=predicted_label,
            confidence=round(confidence, 6),
            is_violation=(pred_idx == 1),
            probabilities=probabilities,
        )
