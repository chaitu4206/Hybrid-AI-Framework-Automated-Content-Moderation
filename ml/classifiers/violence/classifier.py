"""Module 5: BERT Violence-Related Content Detection Classifier (kcrl/Violence)."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional

import torch

from ml.classifiers.base import BaseBertClassifier, ClassifierPrediction
from ml.preprocessing.text_cleaner import clean_violence

VIOLENCE_LABELS: Dict[int, str] = {
    0: "NOT_VIOLENCE",
    1: "VIOLENCE",
}


class ViolenceClassifier(BaseBertClassifier):
    classifier_name = "violence"
    default_version = "violence-bert-v1"
    max_length = 64

    def __init__(
        self,
        model_dir: Path | str,
        device_pref: str = "auto",
        lazy_load: bool = True,
        model_version: Optional[str] = None,
    ) -> None:
        super().__init__(
            model_dir=model_dir,
            cleaner=clean_violence,
            device_pref=device_pref,
            lazy_load=lazy_load,
            model_version=model_version,
        )

    def _predict_impl(self, text: str) -> ClassifierPrediction:
        logits = self._encode_and_infer(text)
        probs = torch.softmax(logits, dim=-1).numpy()
        pred_idx = int(probs.argmax())
        predicted_label = VIOLENCE_LABELS[pred_idx]
        confidence = float(probs[pred_idx])
        probabilities = {
            "not_violence": round(float(probs[0]), 6),
            "violence": round(float(probs[1]), 6),
        }
        return ClassifierPrediction(
            classifier_name=self.classifier_name,
            predicted_label=predicted_label,
            confidence=round(confidence, 6),
            is_violation=(pred_idx == 1),
            probabilities=probabilities,
        )
