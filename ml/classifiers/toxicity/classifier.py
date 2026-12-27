"""Module 1: Multi-label BERT Toxicity Detection Classifier (Jigsaw)."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional

import numpy as np
import torch

from ml.classifiers.base import BaseBertClassifier, ClassifierPrediction
from ml.preprocessing.text_cleaner import clean_toxicity

TOXICITY_LABELS = [
    "toxic",
    "severe_toxic",
    "obscene",
    "threat",
    "insult",
    "identity_hate",
]


class ToxicityClassifier(BaseBertClassifier):
    classifier_name = "toxicity"
    default_version = "toxicity-bert-v3"
    max_length = 128

    def __init__(
        self,
        model_dir: Path | str,
        thresholds_path: Optional[Path | str] = None,
        device_pref: str = "auto",
        lazy_load: bool = True,
        model_version: Optional[str] = None,
    ) -> None:
        super().__init__(
            model_dir=model_dir,
            cleaner=clean_toxicity,
            device_pref=device_pref,
            lazy_load=lazy_load,
            model_version=model_version,
        )
        self.thresholds_path = Path(thresholds_path) if thresholds_path else self.model_dir / "best_thresholds.npy"
        self.thresholds: Dict[str, float] = self._load_thresholds()

    def _load_thresholds(self) -> Dict[str, float]:
        defaults = {label: 0.5 for label in TOXICITY_LABELS}
        if not self.thresholds_path.exists():
            return defaults
        try:
            loaded = np.load(str(self.thresholds_path), allow_pickle=True).item()
            if isinstance(loaded, dict):
                for label in TOXICITY_LABELS:
                    if label in loaded:
                        val = float(loaded[label])
                        if 0.0 <= val <= 1.0:
                            defaults[label] = round(val, 4)
        except Exception:
            return defaults
        return defaults

    def _predict_impl(self, text: str) -> ClassifierPrediction:
        logits = self._encode_and_infer(text)
        probs_tensor = torch.sigmoid(logits).numpy()

        probabilities: Dict[str, float] = {}
        detected_sublabels = []
        for idx, label in enumerate(TOXICITY_LABELS):
            prob = float(probs_tensor[idx])
            probabilities[label] = round(prob, 6)
            if prob >= self.thresholds[label]:
                detected_sublabels.append(label)

        is_violation = len(detected_sublabels) > 0
        if is_violation:
            confidence = max(probabilities[lbl] for lbl in detected_sublabels)
            predicted_label = "TOXIC"
        else:
            confidence = 1.0 - max(probabilities.values())
            predicted_label = "NON_TOXIC"

        return ClassifierPrediction(
            classifier_name=self.classifier_name,
            predicted_label=predicted_label,
            confidence=round(float(confidence), 6),
            is_violation=is_violation,
            probabilities=probabilities,
            detected_sublabels=detected_sublabels,
            thresholds=dict(self.thresholds),
        )
