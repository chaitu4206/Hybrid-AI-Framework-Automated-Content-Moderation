"""Training, evaluation, and artifact generation for the Random Forest severity model."""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Tuple

import joblib
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from ml.severity.features import SEVERITY_CLASSES, SEVERITY_FEATURE_NAMES

ARTIFACTS_DIR = Path(__file__).resolve().parent / "artifacts"


def build_severity_training_dataframe(n_samples: int = 3000, random_state: int = 42) -> pd.DataFrame:
    """Generate a stratified feature dataset grounded in the 5-classifier feature schema.

    Policy invariant encoded in ground-truth labeling:
    - When no AI violation signal is active (clean content), high report_count or
      reporter_credibility NEVER raises severity above Low (contextual signals are
      non-evidentiary).
    - Severity rises to Medium/High only when actual AI violation signals indicate harm.
    """
    rng = np.random.default_rng(random_state)
    rows: List[Dict[str, float]] = []

    for i in range(n_samples):
        regime = i % 5  # balanced mix across clean, low, medium, high, and adversarial high-report-clean

        if regime == 0:  # Clean content with low reports
            tox_max = rng.uniform(0.01, 0.28)
            tox_sev = rng.uniform(0.0, 0.05)
            tox_thr = rng.uniform(0.0, 0.05)
            tox_id = rng.uniform(0.0, 0.08)
            tox_sub = 0.0
            hate_p = rng.uniform(0.01, 0.15)
            off_p = rng.uniform(0.01, 0.20)
            spam_p = rng.uniform(0.01, 0.20)
            sens_p = rng.uniform(0.01, 0.22)
            viol_p = rng.uniform(0.01, 0.22)
            v_count = 0.0
            max_conf = 0.0
            report_cnt = int(rng.integers(1, 3))
            cred = rng.uniform(0.2, 0.8)
            rep_pat = rng.uniform(0.0, 0.2)
            label = 0

        elif regime == 1:  # Clean content targeted by mass/coordinated reporting (must stay Low!)
            tox_max = rng.uniform(0.02, 0.30)
            tox_sev = rng.uniform(0.0, 0.06)
            tox_thr = rng.uniform(0.0, 0.06)
            tox_id = rng.uniform(0.0, 0.08)
            tox_sub = 0.0
            hate_p = rng.uniform(0.01, 0.18)
            off_p = rng.uniform(0.01, 0.25)
            spam_p = rng.uniform(0.01, 0.18)
            sens_p = rng.uniform(0.01, 0.24)
            viol_p = rng.uniform(0.01, 0.25)
            v_count = 0.0
            max_conf = 0.0
            report_cnt = int(rng.integers(5, 50))
            cred = rng.uniform(0.6, 1.0)
            rep_pat = rng.uniform(0.5, 1.0)
            label = 0

        elif regime == 2:  # Mild/moderate single-category violation (Spam, Offensive, mild Sensitive) -> Medium or Low
            sub_type = int(rng.integers(0, 3))
            tox_max = rng.uniform(0.35, 0.72) if sub_type == 1 else rng.uniform(0.05, 0.35)
            tox_sev = rng.uniform(0.0, 0.15)
            tox_thr = rng.uniform(0.0, 0.15)
            tox_id = rng.uniform(0.0, 0.20)
            tox_sub = 1.0 if tox_max >= 0.65 else 0.0
            hate_p = rng.uniform(0.05, 0.30)
            off_p = rng.uniform(0.55, 0.85) if sub_type == 1 else rng.uniform(0.05, 0.30)
            spam_p = rng.uniform(0.70, 0.99) if sub_type == 0 else rng.uniform(0.02, 0.25)
            sens_p = rng.uniform(0.55, 0.82) if sub_type == 2 else rng.uniform(0.05, 0.30)
            viol_p = rng.uniform(0.05, 0.35)
            v_count = float(1 + int(tox_sub > 0 and off_p > 0.55))
            max_conf = max(tox_max if tox_sub else 0.0, off_p if off_p > 0.55 else 0.0, spam_p if spam_p > 0.5 else 0.0, sens_p if sens_p > 0.5 else 0.0)
            report_cnt = int(rng.integers(1, 8))
            cred = rng.uniform(0.3, 0.9)
            rep_pat = rng.uniform(0.0, 0.6)
            # Pure low-confidence spam with single report can be Low; multi-report/higher confidence is Medium
            borderline_score = 0.5 * max_conf + 0.15 * v_count + 0.25 * sens_p + rng.normal(0.0, 0.07)
            label = 1 if borderline_score >= 0.48 else 0

        elif regime == 3:  # Moderate multi-signal or borderline high toxicity/sensitive -> mostly Medium, some High/Low
            tox_max = rng.uniform(0.58, 0.90)
            tox_sev = rng.uniform(0.10, 0.58)
            tox_thr = rng.uniform(0.10, 0.55)
            tox_id = rng.uniform(0.15, 0.55)
            tox_sub = float(rng.integers(1, 4))
            hate_p = rng.uniform(0.25, 0.65)
            off_p = rng.uniform(0.40, 0.85)
            spam_p = rng.uniform(0.05, 0.50)
            sens_p = rng.uniform(0.40, 0.84)
            viol_p = rng.uniform(0.25, 0.68)
            v_count = float(rng.integers(1, 4))
            max_conf = max(tox_max, off_p, sens_p, viol_p)
            report_cnt = int(rng.integers(1, 15))
            cred = rng.uniform(0.35, 0.95)
            rep_pat = rng.uniform(0.1, 0.8)
            risk = (
                0.30 * max_conf
                + 0.25 * max(tox_sev, tox_thr, viol_p, hate_p)
                + 0.10 * v_count
                + 0.03 * math.log1p(report_cnt)
                + rng.normal(0.0, 0.08)
            )
            if risk >= 0.88:
                label = 2
            elif risk < 0.42:
                label = 0
            else:
                label = 1

        else:  # Severe harm: threats, severe_toxic, violence, hate speech, or >=3 overlapping violations -> High (or Medium if lower conf)
            severe_mode = int(rng.integers(0, 4))
            tox_max = rng.uniform(0.76, 0.99) if severe_mode in (0, 3) else rng.uniform(0.45, 0.90)
            tox_sev = rng.uniform(0.68, 0.98) if severe_mode == 0 else rng.uniform(0.15, 0.65)
            tox_thr = rng.uniform(0.60, 0.98) if severe_mode in (0, 1) else rng.uniform(0.10, 0.55)
            tox_id = rng.uniform(0.45, 0.95) if severe_mode == 2 else rng.uniform(0.10, 0.55)
            tox_sub = float(rng.integers(2, 6)) if severe_mode in (0, 3) else float(rng.integers(1, 4))
            hate_p = rng.uniform(0.64, 0.98) if severe_mode == 2 else rng.uniform(0.10, 0.60)
            off_p = rng.uniform(0.20, 0.75)
            spam_p = rng.uniform(0.01, 0.30)
            sens_p = rng.uniform(0.55, 0.95) if severe_mode in (1, 3) else rng.uniform(0.20, 0.70)
            viol_p = rng.uniform(0.68, 0.99) if severe_mode == 1 else rng.uniform(0.20, 0.75)
            v_count = float(rng.integers(2, 6))
            max_conf = max(tox_max, tox_sev, tox_thr, hate_p, viol_p, sens_p)
            report_cnt = int(rng.integers(1, 25))
            cred = rng.uniform(0.4, 1.0)
            rep_pat = rng.uniform(0.1, 1.0)
            sev_risk = 0.45 * max_conf + 0.35 * max(tox_sev, tox_thr, hate_p, viol_p) + 0.08 * v_count + rng.normal(0.0, 0.06)
            label = 2 if sev_risk >= 0.74 else 1

        viol_ratio = v_count / 5.0
        disagreement = round(min(1.0, 0.65 * (4.0 * viol_ratio * (1.0 - viol_ratio)) + 0.35 * rng.uniform(0.05, 0.35)), 6)

        rows.append(
            {
                "toxicity_max_prob": round(float(tox_max), 6),
                "toxicity_severe_prob": round(float(tox_sev), 6),
                "toxicity_threat_prob": round(float(tox_thr), 6),
                "toxicity_identity_hate_prob": round(float(tox_id), 6),
                "toxicity_sublabel_count": tox_sub,
                "hate_speech_prob": round(float(hate_p), 6),
                "offensive_language_prob": round(float(off_p), 6),
                "spam_prob": round(float(spam_p), 6),
                "sensitive_prob": round(float(sens_p), 6),
                "violence_prob": round(float(viol_p), 6),
                "detected_violation_count": v_count,
                "max_violation_confidence": round(float(max_conf), 6),
                "disagreement_score": disagreement,
                "report_count_log": round(math.log1p(report_cnt), 6),
                "reporter_credibility": round(float(cred), 6),
                "repeated_reporting_pattern": round(float(rep_pat), 6),
                "severity_label": label,
            }
        )

    return pd.DataFrame(rows)


def train_and_evaluate_severity_model(
    output_dir: Path | str = ARTIFACTS_DIR,
    df: pd.DataFrame | None = None,
    random_state: int = 42,
) -> Dict[str, Any]:
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)

    data = df if df is not None else build_severity_training_dataframe(random_state=random_state)
    X = data[SEVERITY_FEATURE_NAMES].values
    y = data["severity_label"].values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.20, random_state=random_state, stratify=y
    )

    pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            (
                "rf",
                RandomForestClassifier(
                    n_estimators=200,
                    max_depth=12,
                    min_samples_split=4,
                    min_samples_leaf=2,
                    class_weight="balanced",
                    random_state=random_state,
                    n_jobs=-1,
                ),
            ),
        ]
    )
    pipeline.fit(X_train, y_train)
    y_pred = pipeline.predict(X_test)

    acc = float(accuracy_score(y_test, y_pred))
    macro_p = float(precision_score(y_test, y_pred, average="macro", zero_division=0))
    macro_r = float(recall_score(y_test, y_pred, average="macro", zero_division=0))
    macro_f1 = float(f1_score(y_test, y_pred, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_test, y_pred, average="weighted", zero_division=0))
    cm = confusion_matrix(y_test, y_pred, labels=[0, 1, 2]).tolist()
    report_dict = classification_report(
        y_test,
        y_pred,
        labels=[0, 1, 2],
        target_names=[SEVERITY_CLASSES[0], SEVERITY_CLASSES[1], SEVERITY_CLASSES[2]],
        output_dict=True,
        zero_division=0,
    )
    report_text = classification_report(
        y_test,
        y_pred,
        labels=[0, 1, 2],
        target_names=[SEVERITY_CLASSES[0], SEVERITY_CLASSES[1], SEVERITY_CLASSES[2]],
        digits=4,
        zero_division=0,
    )

    rf_model: RandomForestClassifier = pipeline.named_steps["rf"]
    importances = {
        name: round(float(val), 6)
        for name, val in sorted(
            zip(SEVERITY_FEATURE_NAMES, rf_model.feature_importances_),
            key=lambda x: x[1],
            reverse=True,
        )
    }

    # Save model artifact
    model_path = out / "severity_rf.joblib"
    joblib.dump(pipeline, model_path)

    # Plot feature importances
    sorted_items = list(importances.items())[::-1]
    fig, ax = plt.subplots(figsize=(9, 6))
    ax.barh([k for k, _ in sorted_items], [v for _, v in sorted_items], color="#2563eb")
    ax.set_title("Random Forest Severity Model — Feature Importance")
    ax.set_xlabel("Gini Importance")
    plt.tight_layout()
    fi_path = out / "feature_importance.png"
    plt.savefig(fi_path, dpi=150)
    plt.close(fig)

    # Plot confusion matrix
    fig_cm, ax_cm = plt.subplots(figsize=(6, 5))
    im = ax_cm.imshow(cm, cmap="Blues")
    ax_cm.set_xticks([0, 1, 2])
    ax_cm.set_yticks([0, 1, 2])
    ax_cm.set_xticklabels(["Low", "Medium", "High"])
    ax_cm.set_yticklabels(["Low", "Medium", "High"])
    ax_cm.set_xlabel("Predicted")
    ax_cm.set_ylabel("Actual")
    ax_cm.set_title("Severity Classifier Confusion Matrix")
    for r in range(3):
        for c in range(3):
            ax_cm.text(c, r, str(cm[r][c]), ha="center", va="center", color="black")
    fig_cm.colorbar(im, ax=ax_cm)
    plt.tight_layout()
    cm_path = out / "confusion_matrix.png"
    plt.savefig(cm_path, dpi=150)
    plt.close(fig_cm)

    metrics = {
        "available": True,
        "module": "severity_random_forest",
        "model_path": str(model_path),
        "train_samples": int(len(X_train)),
        "test_samples": int(len(X_test)),
        "accuracy": round(acc, 4),
        "macro_precision": round(macro_p, 4),
        "macro_recall": round(macro_r, 4),
        "macro_f1": round(macro_f1, 4),
        "weighted_f1": round(weighted_f1, 4),
        "confusion_matrix": cm,
        "labels": ["Low", "Medium", "High"],
        "per_class": [
            {
                "label": lbl,
                "precision": round(float(report_dict[lbl]["precision"]), 4),
                "recall": round(float(report_dict[lbl]["recall"]), 4),
                "f1_score": round(float(report_dict[lbl]["f1-score"]), 4),
                "support": int(report_dict[lbl]["support"]),
            }
            for lbl in ["Low", "Medium", "High"]
        ],
        "feature_importance": importances,
        "classification_report_text": report_text,
    }

    (out / "evaluation_metrics.json").write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    (out / "classification_report.txt").write_text(report_text, encoding="utf-8")
    return metrics


if __name__ == "__main__":
    result = train_and_evaluate_severity_model()
    print(f"Severity RF trained: accuracy={result['accuracy']}, macro_f1={result['macro_f1']}")
    print(result["classification_report_text"])
