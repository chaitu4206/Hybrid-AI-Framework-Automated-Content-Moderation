"""Module 2: BERT Hate Speech & Offensive Language Classifier (Davidson)."""

from __future__ import annotations

from pathlib import Path
from typing import Dict, Optional

import torch

from ml.classifiers.base import BaseBertClassifier, ClassifierPrediction
from ml.preprocessing.text_cleaner import clean_hate_speech

HATE_SPEECH_LABELS: Dict[int, str] = {
    0: "HATE_SPEECH",
    1: "OFFENSIVE_LANGUAGE",
    2: "NEITHER",
}


class HateSpeechClassifier(BaseBertClassifier):
    classifier_name = "hate_speech"
    default_version = "hate-speech-bert-v1"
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
            cleaner=clean_hate_speech,
            device_pref=device_pref,
            lazy_load=lazy_load,
            model_version=model_version,
        )

    def _predict_impl(self, text: str) -> ClassifierPrediction:
        logits = self._encode_and_infer(text)
        probs = torch.softmax(logits, dim=-1).numpy()
        pred_idx = int(probs.argmax())
        predicted_label = HATE_SPEECH_LABELS[pred_idx]
        confidence = float(probs[pred_idx])
        probabilities = {
            "hate_speech": round(float(probs[0]), 6),
            "offensive_language": round(float(probs[1]), 6),
            "neither": round(float(probs[2]), 6),
        }
        is_violation = pred_idx in (0, 1)
        detected_sublabels = [predicted_label.lower()] if is_violation else []
        return ClassifierPrediction(
            classifier_name=self.classifier_name,
            predicted_label=predicted_label,
            confidence=round(confidence, 6),
            is_violation=is_violation,
            probabilities=probabilities,
            detected_sublabels=detected_sublabels,
        )
