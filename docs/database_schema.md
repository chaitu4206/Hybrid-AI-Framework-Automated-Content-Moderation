# PostgreSQL Relational Database Schema

The platform uses 10 normalized relational tables defined via SQLAlchemy 2.0 ORM in `backend/app/models/db_models.py` and provisioned for PostgreSQL 16 in `docker-compose.yml`.

## Tables & Relationships

1. **`users`**
   - Primary Key: `id`
   - Unique Indexed Columns: `username`, `email`
   - Indexed Columns: `role`
   - Fields: `full_name`, `hashed_password` (bcrypt), `is_active`, `created_at`, `updated_at`

2. **`reported_content`** (Deduplicated Social Media Content)
   - Primary Key: `id`
   - Unique Indexed Column: `content_hash` (SHA-256 of `platform + external_content_id + normalized_text`)
   - Composite Index: `(platform, external_content_id)`
   - Fields: `platform`, `external_content_id`, `content_text`, `report_count`, `first_reported_at`, `last_reported_at`

3. **`reports`** (Individual User Report Submissions)
   - Primary Key: `id`
   - Foreign Key: `content_id -> reported_content.id` (CASCADE)
   - Unique Indexed Column: `report_code` (`RPT-YYYYMMDD-XXXXXXXX`)
   - Indexed Columns: `platform`, `reporter_ref`, `status`, `priority_score`, `created_at`
   - Fields: `report_reason`, `reporter_credibility`, `is_duplicate`, `updated_at`

4. **`model_predictions`** (Five Specialized BERT Outputs per Report)
   - Primary Key: `id`
   - Foreign Keys: `report_id -> reports.id`, `content_id -> reported_content.id`
   - Indexed Columns: `report_id`, `content_id`, `classifier_name`, `predicted_label`, `is_violation`
   - Fields: `confidence`, `probabilities_json`, `detected_sublabels_json`, `thresholds_json`, `model_version`, `latency_ms`, `created_at`

5. **`severity_predictions`** (Random Forest Severity Assessment)
   - Primary Key: `id`
   - Foreign Key (Unique): `report_id -> reports.id`
   - Indexed Column: `severity_level` (`Low`, `Medium`, `High`)
   - Fields: `severity_score`, `probabilities_json`, `feature_vector_json`, `contextual_guard_applied`, `model_version`, `created_at`

6. **`moderation_decisions`** (Rule-Based Decision Engine Record)
   - Primary Key: `id`
   - Foreign Key (Unique): `report_id -> reports.id`
   - Indexed Columns: `recommended_action`, `final_action`, `requires_human_review`
   - Fields: `confidence_summary`, `review_triggers_json`, `reasons_json`, `explanation_text`, `thresholds_snapshot_json`, `is_overridden`, `decided_at`, `updated_at`

7. **`moderator_reviews`** (Human-in-the-Loop Reviews & Overrides)
   - Primary Key: `id`
   - Foreign Keys: `report_id -> reports.id`, `decision_id -> moderation_decisions.id`, `reviewer_id -> users.id`
   - Indexed Column: `reviewed_at`
   - Fields: `action_taken`, `previous_recommended_action`, `is_override`, `corrected_category`, `moderator_comment`, `justification`

8. **`audit_logs`** (Immutable Lifecycle Audit Stream)
   - Primary Key: `id`
   - Foreign Keys: `report_id -> reports.id` (nullable), `actor_id -> users.id` (nullable)
   - Indexed Columns: `report_id`, `entity_type`, `event_type`, `created_at`
   - Fields: `entity_id`, `actor_name`, `previous_status`, `new_status`, `details_json`

9. **`feedback_records`** (Reviewed Training Feedback)
   - Primary Key: `id`
   - Foreign Keys: `review_id -> moderator_reviews.id`, `report_id -> reports.id`
   - Indexed Columns: `target_module`, `is_reviewed`, `used_in_retraining`
   - Fields: `content_text`, `original_label`, `corrected_label`, `is_validated`, `dataset_version`, `created_at`

10. **`model_versions`** (Registry & Validation Gate Metadata)
    - Primary Key: `id`
    - Foreign Key: `approved_by -> users.id` (nullable)
    - Unique Constraint: `(module_name, version_tag)`
    - Indexed Columns: `module_name`, `is_production`
    - Fields: `artifact_path`, `metrics_json`, `dataset_version`, `validation_status`, `notes`, `trained_at`
