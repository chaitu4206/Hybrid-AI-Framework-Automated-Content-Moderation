"""Shared base abstractions for all five BERT content-classification modules."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from pathlib import Path
import time
from typing import Callable, Dict, List, Optional

import torch
from transformers import AutoModelForSequenceClassification, AutoTokenizer


class ModelUnavailableError(RuntimeError):
    """Raised when required local BERT weights or tokenizer files are missing or unpulled."""


@dataclass
class ClassifierPrediction:
    classifier_name: str
    predicted_label: str
    confidence: float
    is_violation: bool
    probabilities: Dict[str, float]
    detected_sublabels: List[str] = field(default_factory=list)
    thresholds: Optional[Dict[str, float]] = None
    latency_ms: float = 0.0
    model_version: str = "v1.0.0"

    def to_dict(self) -> Dict[str, object]:
        return asdict(self)


def resolve_device(device_pref: str = "auto") -> torch.device:
    if device_pref == "cpu":
        return torch.device("cpu")
    if device_pref == "cuda":
        return torch.device("cuda" if torch.cuda.is_available() else "cpu")
    return torch.device("cuda" if torch.cuda.is_available() else "cpu")


def validate_model_directory(model_dir: Path) -> None:
    if not model_dir.exists():
        raise ModelUnavailableError(f"Model directory does not exist: {model_dir}")

    for req in ("config.json", "tokenizer.json"):
        if not (model_dir / req).exists():
            raise ModelUnavailableError(f"Missing required model file '{req}' in {model_dir}")

    weights_path = model_dir / "model.safetensors"
    bin_path = model_dir / "pytorch_model.bin"
    active_weights = weights_path if weights_path.exists() else bin_path

    if not active_weights.exists():
        raise ModelUnavailableError(f"Missing model weights in {model_dir}")

    # Detect Git LFS pointer stub (< 1 KB starting with git-lfs spec header)
    if active_weights.stat().st_size < 1024:
        header = active_weights.read_text(encoding="utf-8", errors="ignore")
        if "git-lfs.github.com/spec" in header:
            raise ModelUnavailableError(
                f"Model weights at {active_weights} are an unpulled Git LFS pointer. "
                "Run 'python scripts/download_models.py' to download the trained weights."
            )


class BaseBertClassifier:
    """Thread-safe lazy/eager loader and predictor for a fine-tuned BERT sequence classifier."""

    classifier_name: str = "base"
    default_version: str = "v1.0.0"
    max_length: int = 128

    def __init__(
        self,
        model_dir: Path | str,
        cleaner: Callable[[str], str],
        device_pref: str = "auto",
        lazy_load: bool = True,
        model_version: Optional[str] = None,
    ) -> None:
        self.model_dir = Path(model_dir)
        self.cleaner = cleaner
        self.device = resolve_device(device_pref)
        self.model_version = model_version or self.default_version
        self._tokenizer = None
        self._model = None

        if not lazy_load:
            self.load()

    @property
    def is_loaded(self) -> bool:
        return self._model is not None and self._tokenizer is not None

    def is_available(self) -> bool:
        try:
            validate_model_directory(self.model_dir)
            return True
        except ModelUnavailableError:
            return False

    def load(self) -> None:
        if self.is_loaded:
            return
        validate_model_directory(self.model_dir)
        self._tokenizer = AutoTokenizer.from_pretrained(
            str(self.model_dir),
            use_fast=True,
            local_files_only=True,
        )
        self._model = AutoModelForSequenceClassification.from_pretrained(
            str(self.model_dir),
            local_files_only=True,
            low_cpu_mem_usage=True,
        )
        self._model.to(self.device)
        self._model.eval()

    def _encode_and_infer(self, text: str) -> torch.Tensor:
        self.load()
        cleaned = self.cleaner(text)
        if not cleaned:
            cleaned = text.strip()
        inputs = self._tokenizer(
            cleaned,
            return_tensors="pt",
            truncation=True,
            padding=True,
            max_length=self.max_length,
        )
        inputs = {k: v.to(self.device) for k, v in inputs.items()}
        with torch.no_grad():
            outputs = self._model(**inputs)
        return outputs.logits[0].detach().cpu()

    def predict(self, text: str) -> ClassifierPrediction:
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Input text must be a non-empty string.")
        start = time.perf_counter()
        result = self._predict_impl(text)
        result.latency_ms = round((time.perf_counter() - start) * 1000.0, 2)
        result.model_version = self.model_version
        return result

    def _predict_impl(self, text: str) -> ClassifierPrediction:
        raise NotImplementedError
