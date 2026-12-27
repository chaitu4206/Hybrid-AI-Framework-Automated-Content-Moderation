# Architecture Specification — Hybrid AI Framework for Automated Content Moderation

## 1. Existing Repository Audit

This unified platform integrates five fine-tuned BERT classification repositories into one modular hybrid AI moderation pipeline:

| Module | Source Repository | Base Architecture | Problem Type | Labels / Output | Max Seq Len | Saved Evaluation Source |
|---|---|---|---|---|---|---|
| Toxicity | `BERT-Toxic-Content-Moderation` | `bert-base-uncased` | Multi-label (6 sigmoid outputs + tuned thresholds) | `toxic`, `severe_toxic`, `obscene`, `threat`, `insult`, `identity_hate` | 128 (inference) | `models/evaluation-v3/results.npz` (2,000 test samples: Micro F1 = 0.6922, Macro F1 = 0.5029) |
| Hate Speech | `Hate-Speech-Detection` | `bert-base-uncased` | 3-class softmax | `0: hate_speech`, `1: offensive_language`, `2: neither` | 128 | `results/hate_speech/classification_report.txt` (1,000 test samples: Accuracy = 91.30%, Macro F1 = 0.7586) |
| Spam | `Spam-Detection` | `bert-base-uncased` | 2-class softmax | `0: ham`, `1: spam` | 128 | `results/spam/classification_report.txt` (500 test samples: Accuracy = 99.00%, Macro F1 = 0.9780) |
| Sensitive Content | `Sensitive-Content-Detection` | `bert-base-uncased` | 2-class softmax | `0: NOT SENSITIVE`, `1: SENSITIVE` | 128 | `results/sensitive/classification_report.txt` (2,000 test samples: Accuracy = 78.85%, Macro F1 = 0.7878) |
| Violence | `Violence-Detection` | `bert-base-uncased` | 2-class softmax | `0: NOT_VIOLENCE`, `1: VIOLENCE` | 64 | `results/violence/classification_report.txt` (500 test samples: Accuracy = 66.60%, Macro F1 = 0.6591) |

### Key Observations from Inspection
1. **Model Weights Storage**: All 5 repositories track `model.safetensors` (~438 MB each) via Git LFS alongside `config.json`, `tokenizer.json`, and `tokenizer_config.json`.
2. **Preprocessing Differences Preserved Per Classifier**:
   - **Toxicity**: Lowercase, remove URLs, HTML tags, `@username`, normalize whitespace (`clean_text`).
   - **Hate Speech**: Unescape HTML entities, replace `@username` -> `@USER`, URLs -> `HTTPURL`, normalize whitespace.
   - **Spam**: Unescape HTML entities, URLs -> `HTTPURL`, emails -> `EMAIL`, phone numbers -> `PHONE`, normalize whitespace.
   - **Sensitive Content**: Raw text normalized for whitespace, tokenized directly (`max_length=128`).
   - **Violence**: Remove URLs, normalize whitespace, tokenized with `max_length=64`.
3. **Graceful Degradation**: Each classifier module resolves its weights from `ml/model_registry/<module>/` (or an explicit path override), verifies that `model.safetensors` is an actual binary weight file (not an unpulled Git LFS text pointer), and raises a structured `ModelUnavailableError` instead of fabricating predictions when weights are absent.

## 2. End-to-End Hybrid Pipeline

1. **Report Ingestion & Validation** (`backend/app/services/report_service.py`): Validates platform (`X` or `YouTube`), non-empty text, deduplicates/links repeated reports against `reported_content`, tracks report count and reporter credibility metadata.
2. **Unified Text Preprocessing** (`ml/preprocessing/text_cleaner.py`): Applies shared sanitization while exposing per-classifier text normalization matching each model's training contract.
3. **Five-Classifier Inference Pipeline** (`ml/classifiers/pipeline.py`): Runs all five BERT classifiers (supporting both eager and lazy loading) and returns normalized probabilities, predicted labels, confidence scores, and classifier latency.
4. **Random Forest Severity Scoring** (`ml/severity/`): Extracts numeric features from the 5 classifier outputs + contextual report metadata (`report_count`, `reporter_credibility`, `repeated_reporting_ratio`) — strictly treating contextual signals as non-evidentiary risk context rather than proof of harm — and predicts `Low`, `Medium`, or `High` severity with class probabilities.
5. **Rule-Based Decision Engine** (`ml/decision_engine/`): Combines classifier confidences, violation count, inter-classifier disagreement, and severity prediction against configurable thresholds to output `ALLOW`, `WARN`, `REMOVE`, or `ESCALATE` along with human-readable rule-based reasoning and human-review triggers.
6. **Human-in-the-Loop & Auditing** (`backend/app/moderation/`, `backend/app/auditing/`): Routes uncertain, severe, or conflicting cases to the moderator queue, records immutable audit logs for every state transition, and stores moderator overrides with justification.
7. **Feedback & Controlled Retraining** (`ml/retraining/`): Collects only human-reviewed feedback records, creates versioned training datasets, retrains candidate classifiers/severity models, evaluates on held-out validation splits, and enforces promotion gates (never replacing a production model without validation improvement/approval).

## 3. PostgreSQL Relational Schema (10 Tables)

1. `users` — Moderators, admins, analysts (hashed credentials, roles, active status).
2. `reported_content` — Deduplicated normalized content items (`platform`, `external_content_id`, `content_text`, `content_hash`, `report_count`, `first_reported_at`, `last_reported_at`).
3. `reports` — Individual user report submissions referencing `reported_content` (`report_reason`, `reporter_ref`, `reporter_credibility`, `status`, `priority_score`, `created_at`).
4. `model_predictions` — Stored outputs from all five BERT modules per inference run (`classifier_name`, `predicted_label`, `confidence`, `probabilities_json`, `is_violation`, `model_version_id`, `latency_ms`).
5. `severity_predictions` — Random Forest severity output (`severity_level`, `severity_score`, `probabilities_json`, `feature_vector_json`, `model_version_id`).
6. `moderation_decisions` — Decision Engine output (`recommended_action`, `final_action`, `confidence_summary`, `requires_human_review`, `reasoning_json`, `explanation_text`, `thresholds_snapshot`).
7. `moderator_reviews` — Human-in-the-loop actions (`reviewer_id`, `decision_id`, `action_taken`, `is_override`, `corrected_category`, `justification`, `reviewed_at`).
8. `audit_logs` — Append-only audit trail (`entity_type`, `entity_id`, `report_id`, `actor_id`, `event_type`, `previous_status`, `new_status`, `details_json`, `created_at`).
9. `feedback_records` — Verified training samples derived exclusively from reviewed decisions (`review_id`, `content_text`, `target_module`, `original_label`, `corrected_label`, `dataset_version`, `is_reviewed`, `used_in_retraining`).
10. `model_versions` — Registry metadata for classifier and severity models (`module_name`, `version_tag`, `artifact_path`, `metrics_json`, `is_production`, `validation_status`, `trained_at`, `approved_by`).
