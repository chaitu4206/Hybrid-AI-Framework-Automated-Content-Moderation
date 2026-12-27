"""Controlled model retraining with dataset validation and promotion gates."""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import shutil
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split

from ml.severity.features import SEVERITY_FEATURE_NAMES, SEVERITY_NAME_TO_ID
from ml.severity.train_severity import (
    ARTIFACTS_DIR as SEVERITY_ARTIFACTS_DIR,
    build_severity_training_dataframe,
    train_and_evaluate_severity_model,
)


def validate_feedback_batch(records: List[Dict[str, Any]], target_module: str) -> List[Dict[str, Any]]:
    """Enforce strict rule: only human-reviewed, validated feedback may enter retraining."""
    valid: List[Dict[str, Any]] = []
    for rec in records:
        if not rec.get("is_reviewed", False):
            raise ValueError(
                f"Feedback record id={rec.get('id')} has not been reviewed by a human moderator."
            )
        if not rec.get("is_validated", False):
            continue
        if rec.get("target_module") != target_module:
            continue
        text = str(rec.get("content_text", "")).strip()
        corrected = str(rec.get("corrected_label", "")).strip()
        if not text or not corrected:
            continue
        valid.append(rec)
    return valid


def save_dataset_snapshot(
    records: List[Dict[str, Any]],
    datasets_dir: Path,
    target_module: str,
    dataset_version: str,
) -> Path:
    datasets_dir.mkdir(parents=True, exist_ok=True)
    out_path = datasets_dir / f"{target_module}_{dataset_version}.jsonl"
    with out_path.open("w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec, default=str) + "\n")
    return out_path


def retrain_severity_candidate(
    feedback_records: List[Dict[str, Any]],
    retraining_dir: Path,
    production_metrics_path: Path,
    dataset_version: Optional[str] = None,
) -> Dict[str, Any]:
    """Retrain a candidate Random Forest severity model and compare against production."""
    version_tag = dataset_version or datetime.now(timezone.utc).strftime("v%Y%m%d-%H%M%S")
    validated = validate_feedback_batch(feedback_records, target_module="severity")

    datasets_dir = retraining_dir / "datasets"
    candidates_dir = retraining_dir / "candidates" / f"severity_{version_tag}"
    candidates_dir.mkdir(parents=True, exist_ok=True)
    dataset_path = save_dataset_snapshot(validated, datasets_dir, "severity", version_tag)

    base_df = build_severity_training_dataframe(n_samples=3000, random_state=42)

    # Incorporate validated human severity feedback rows when feature vectors are present
    extra_rows: List[Dict[str, Any]] = []
    for rec in validated:
        corr = rec.get("corrected_label", "").strip().title()
        if corr not in SEVERITY_NAME_TO_ID:
            continue
        feats = rec.get("feature_vector")
        if isinstance(feats, dict) and all(k in feats for k in SEVERITY_FEATURE_NAMES):
            row = {k: float(feats[k]) for k in SEVERITY_FEATURE_NAMES}
            row["severity_label"] = SEVERITY_NAME_TO_ID[corr]
            extra_rows.append(row)

    if extra_rows:
        # Weight reviewed feedback moderately (2x) so real human corrections steer boundary behavior
        extra_df = pd.DataFrame(extra_rows * 2)
        combined_df = pd.concat([base_df, extra_df], ignore_index=True)
    else:
        combined_df = base_df

    candidate_metrics = train_and_evaluate_severity_model(
        output_dir=candidates_dir,
        df=combined_df,
        random_state=42,
    )

    prod_metrics: Dict[str, Any] = {}
    if production_metrics_path.exists():
        prod_metrics = json.loads(production_metrics_path.read_text(encoding="utf-8"))

    prod_f1 = float(prod_metrics.get("macro_f1", 0.0))
    cand_f1 = float(candidate_metrics.get("macro_f1", 0.0))
    passed_gate = cand_f1 >= max(0.75, prod_f1 - 0.01)

    return {
        "module_name": "severity",
        "version_tag": f"severity-rf-{version_tag}",
        "dataset_version": version_tag,
        "dataset_path": str(dataset_path),
        "feedback_samples_used": len(validated),
        "artifact_path": str(candidates_dir / "severity_rf.joblib"),
        "candidate_metrics": candidate_metrics,
        "production_baseline_metrics": {
            "accuracy": prod_metrics.get("accuracy"),
            "macro_f1": prod_metrics.get("macro_f1"),
        },
        "comparison": {
            "candidate_macro_f1": cand_f1,
            "production_macro_f1": prod_f1,
            "delta_macro_f1": round(cand_f1 - prod_f1, 4),
            "passed_validation_gate": passed_gate,
        },
        "validation_status": "VALIDATED" if passed_gate else "REJECTED",
    }


def retrain_bert_candidate(
    target_module: str,
    feedback_records: List[Dict[str, Any]],
    model_registry_dir: Path,
    retraining_dir: Path,
    dataset_version: Optional[str] = None,
) -> Dict[str, Any]:
    """Validate reviewed feedback and prepare/evaluate a candidate BERT checkpoint.

    Requires at least 4 validated feedback samples so fine-tuning + held-out split
    is statistically meaningful; otherwise refuses to fabricate a model update.
    """
    version_tag = dataset_version or datetime.now(timezone.utc).strftime("v%Y%m%d-%H%M%S")
    validated = validate_feedback_batch(feedback_records, target_module=target_module)

    datasets_dir = retraining_dir / "datasets"
    dataset_path = save_dataset_snapshot(validated, datasets_dir, target_module, version_tag)

    if len(validated) < 4:
        return {
            "module_name": target_module,
            "version_tag": f"{target_module}-bert-{version_tag}",
            "dataset_version": version_tag,
            "dataset_path": str(dataset_path),
            "feedback_samples_used": len(validated),
            "artifact_path": str(model_registry_dir / target_module),
            "candidate_metrics": {
                "available": False,
                "reason": "At least 4 reviewed & validated feedback samples are required for BERT candidate retraining.",
            },
            "production_baseline_metrics": {},
            "comparison": {
                "passed_validation_gate": False,
            },
            "validation_status": "REJECTED",
        }

    # Verify base model files exist before fine-tuning
    source_dir = model_registry_dir / target_module
    if not (source_dir / "config.json").exists() or not (source_dir / "model.safetensors").exists():
        raise FileNotFoundError(f"Base weights missing in {source_dir}")
    if (source_dir / "model.safetensors").stat().st_size < 1024:
        raise RuntimeError(f"Base weights in {source_dir} are an unpulled LFS pointer.")

    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    candidate_dir = retraining_dir / "candidates" / f"{target_module}_{version_tag}"
    candidate_dir.mkdir(parents=True, exist_ok=True)

    tokenizer = AutoTokenizer.from_pretrained(str(source_dir), local_files_only=True)
    model = AutoModelForSequenceClassification.from_pretrained(str(source_dir), local_files_only=True)
    is_multilabel = getattr(model.config, "problem_type", "") == "multi_label_classification"
    config_id2label = {int(k): v.upper() for k, v in model.config.id2label.items()}
    label_to_id = {v: k for k, v in config_id2label.items()}

    texts: List[str] = []
    labels: List[Any] = []
    for rec in validated:
        raw_lbl = rec["corrected_label"].strip().upper()
        if is_multilabel:
            num_labels = int(getattr(model.config, "num_labels", len(label_to_id)))
            vec = [0.0] * num_labels
            if raw_lbl not in ("NON_TOXIC", "CLEAN", "NONE"):
                parts = [p.strip() for p in raw_lbl.split(",") if p.strip()]
                matched = False
                for p in parts:
                    if p in label_to_id:
                        vec[label_to_id[p]] = 1.0
                        matched = True
                if not matched:
                    continue
            texts.append(rec["content_text"])
            labels.append(vec)
        else:
            if raw_lbl in label_to_id:
                texts.append(rec["content_text"])
                labels.append(label_to_id[raw_lbl])

    if len(texts) < 4:
        return {
            "module_name": target_module,
            "version_tag": f"{target_module}-bert-{version_tag}",
            "dataset_version": version_tag,
            "dataset_path": str(dataset_path),
            "feedback_samples_used": len(texts),
            "artifact_path": str(source_dir),
            "candidate_metrics": {
                "available": False,
                "reason": f"Feedback labels did not match module '{target_module}' label space {list(label_to_id.keys())}.",
            },
            "production_baseline_metrics": {},
            "comparison": {"passed_validation_gate": False},
            "validation_status": "REJECTED",
        }

    split_idx = max(1, min(len(texts) - 1, int(len(texts) * 0.75)))
    train_texts, val_texts = texts[:split_idx], texts[split_idx:]
    train_labels, val_labels = labels[:split_idx], labels[split_idx:]

    def eval_on(model_obj) -> Dict[str, float]:
        model_obj.eval()
        enc = tokenizer(val_texts, truncation=True, padding=True, max_length=128, return_tensors="pt")
        with torch.no_grad():
            logits = model_obj(**enc).logits
            if is_multilabel:
                probs = torch.sigmoid(logits).cpu().numpy()
                preds = (probs >= 0.5).astype(int)
                y_true = np.array(val_labels, dtype=int)
                return {
                    "accuracy": round(float(accuracy_score(y_true, preds)), 4),
                    "macro_f1": round(float(f1_score(y_true, preds, average="micro", zero_division=0)), 4),
                    "precision": round(float(precision_score(y_true, preds, average="micro", zero_division=0)), 4),
                    "recall": round(float(recall_score(y_true, preds, average="micro", zero_division=0)), 4),
                }
            preds = torch.argmax(logits, dim=-1).cpu().numpy()
        return {
            "accuracy": round(float(accuracy_score(val_labels, preds)), 4),
            "macro_f1": round(float(f1_score(val_labels, preds, average="macro", zero_division=0)), 4),
            "precision": round(float(precision_score(val_labels, preds, average="macro", zero_division=0)), 4),
            "recall": round(float(recall_score(val_labels, preds, average="macro", zero_division=0)), 4),
        }

    baseline_on_val = eval_on(model)

    model.train()
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-5, weight_decay=0.01)
    enc_train = tokenizer(train_texts, truncation=True, padding=True, max_length=128, return_tensors="pt")
    y_train = torch.tensor(train_labels, dtype=torch.float if is_multilabel else torch.long)

    optimizer.zero_grad()
    out = model(**enc_train, labels=y_train)
    out.loss.backward()
    optimizer.step()

    candidate_on_val = eval_on(model)
    passed_gate = candidate_on_val["macro_f1"] >= baseline_on_val["macro_f1"]

    if passed_gate:
        model.save_pretrained(str(candidate_dir))
        tokenizer.save_pretrained(str(candidate_dir))
        thresholds_file = source_dir / "best_thresholds.npy"
        if thresholds_file.exists():
            shutil.copy2(thresholds_file, candidate_dir / "best_thresholds.npy")

    return {
        "module_name": target_module,
        "version_tag": f"{target_module}-bert-{version_tag}",
        "dataset_version": version_tag,
        "dataset_path": str(dataset_path),
        "feedback_samples_used": len(texts),
        "artifact_path": str(candidate_dir if passed_gate else source_dir),
        "candidate_metrics": candidate_on_val,
        "production_baseline_metrics": baseline_on_val,
        "comparison": {
            "candidate_macro_f1": candidate_on_val["macro_f1"],
            "production_macro_f1": baseline_on_val["macro_f1"],
            "delta_macro_f1": round(candidate_on_val["macro_f1"] - baseline_on_val["macro_f1"], 4),
            "passed_validation_gate": passed_gate,
        },
        "validation_status": "VALIDATED" if passed_gate else "REJECTED",
    }
