"""Parse and compute real evaluation metrics from saved model artifacts.

No fabricated numbers: all metrics come directly from saved evaluation outputs
or live evaluation runs against labeled datasets.
"""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
import re
from typing import Any, Dict, List

import numpy as np
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score, confusion_matrix


BASELINE_REPORTS_DIR = Path(__file__).resolve().parent / "baseline_reports"
TOXICITY_LABELS = ["toxic", "severe_toxic", "obscene", "threat", "insult", "identity_hate"]


def _parse_classification_report_txt(path: Path) -> Dict[str, Any]:
    text = path.read_text(encoding="utf-8")
    per_class: List[Dict[str, Any]] = []
    summary: Dict[str, Any] = {}

    row_re = re.compile(
        r"^\s*([A-Za-z0-9_ \-]+?)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+)\s*$"
    )
    acc_re = re.compile(r"^\s*accuracy\s+(\d+\.\d+)\s+(\d+)\s*$")

    for line in text.splitlines():
        acc_m = acc_re.match(line)
        if acc_m:
            summary["accuracy"] = float(acc_m.group(1))
            summary["support"] = int(acc_m.group(2))
            continue
        row_m = row_re.match(line)
        if row_m:
            name = row_m.group(1).strip()
            entry = {
                "label": name,
                "precision": float(row_m.group(2)),
                "recall": float(row_m.group(3)),
                "f1_score": float(row_m.group(4)),
                "support": int(row_m.group(5)),
            }
            if name in ("macro avg", "weighted avg"):
                key = name.replace(" ", "_")
                summary[key] = entry
            else:
                per_class.append(entry)

    return {"per_class": per_class, "summary": summary, "raw_report": text}


def load_toxicity_metrics(npz_path: Path | None = None) -> Dict[str, Any]:
    target = npz_path or (BASELINE_REPORTS_DIR / "toxicity_results.npz")
    if not target.exists():
        return {"available": False, "error": f"Missing {target}"}

    data = np.load(str(target))
    preds = data["predictions"]
    labels = data["labels"]

    per_class = []
    for idx, name in enumerate(TOXICITY_LABELS):
        y_true = labels[:, idx]
        y_pred = preds[:, idx]
        cm = confusion_matrix(y_true, y_pred, labels=[0, 1]).tolist()
        per_class.append(
            {
                "label": name,
                "precision": round(float(precision_score(y_true, y_pred, zero_division=0)), 4),
                "recall": round(float(recall_score(y_true, y_pred, zero_division=0)), 4),
                "f1_score": round(float(f1_score(y_true, y_pred, zero_division=0)), 4),
                "support": int(y_true.sum()),
                "confusion_matrix": cm,
            }
        )

    return {
        "available": True,
        "module": "toxicity",
        "dataset": "Jigsaw Toxic Comment Classification (2,000 test sample)",
        "test_samples": int(len(labels)),
        "micro_f1": round(float(f1_score(labels, preds, average="micro", zero_division=0)), 4),
        "macro_f1": round(float(f1_score(labels, preds, average="macro", zero_division=0)), 4),
        "subset_accuracy": round(float(accuracy_score(labels, preds)), 4),
        "per_class": per_class,
    }


@lru_cache(maxsize=1)
def load_all_baseline_evaluations() -> Dict[str, Any]:
    results: Dict[str, Any] = {
        "toxicity": load_toxicity_metrics(),
    }

    specs = {
        "hate_speech": {
            "report": "hate_speech_classification_report.txt",
            "dataset": "Davidson Hate Speech & Offensive Language (1,000 test sample)",
        },
        "spam": {
            "report": "spam_classification_report.txt",
            "dataset": "UCI SMS Spam Collection (500 test sample)",
        },
        "sensitive": {
            "report": "sensitive_classification_report.txt",
            "dataset": "cardiffnlp/x_sensitive (2,000 test sample)",
            "cm_txt": "sensitive_confusion_matrix.txt",
        },
        "violence": {
            "report": "violence_classification_report.txt",
            "dataset": "kcrl/Violence (500 test sample)",
        },
    }

    for module, cfg in specs.items():
        report_path = BASELINE_REPORTS_DIR / cfg["report"]
        if not report_path.exists():
            results[module] = {"available": False, "error": f"Missing {report_path}"}
            continue
        parsed = _parse_classification_report_txt(report_path)
        entry: Dict[str, Any] = {
            "available": True,
            "module": module,
            "dataset": cfg["dataset"],
            "accuracy": parsed["summary"].get("accuracy"),
            "test_samples": parsed["summary"].get("support"),
            "macro_f1": parsed["summary"].get("macro_avg", {}).get("f1_score"),
            "weighted_f1": parsed["summary"].get("weighted_avg", {}).get("f1_score"),
            "macro_precision": parsed["summary"].get("macro_avg", {}).get("precision"),
            "macro_recall": parsed["summary"].get("macro_avg", {}).get("recall"),
            "per_class": parsed["per_class"],
        }
        if "cm_txt" in cfg:
            cm_path = BASELINE_REPORTS_DIR / cfg["cm_txt"]
            if cm_path.exists():
                rows = [
                    [int(v) for v in line.strip().split()]
                    for line in cm_path.read_text(encoding="utf-8").splitlines()
                    if line.strip()
                ]
                entry["confusion_matrix"] = rows
        results[module] = entry

    return results
