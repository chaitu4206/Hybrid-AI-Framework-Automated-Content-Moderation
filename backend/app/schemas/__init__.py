"""Pydantic request and response schemas for the API."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator


PlatformType = Literal[
    "X",
    "YouTube",
    "Reddit",
    "Instagram",
    "Facebook",
    "TikTok",
    "Discord",
    "Telegram",
    "Other",
]

PLATFORM_ALIASES: Dict[str, PlatformType] = {
    "x": "X",
    "twitter": "X",
    "x (twitter)": "X",
    "youtube": "YouTube",
    "yt": "YouTube",
    "reddit": "Reddit",
    "instagram": "Instagram",
    "ig": "Instagram",
    "facebook": "Facebook",
    "fb": "Facebook",
    "tiktok": "TikTok",
    "discord": "Discord",
    "telegram": "Telegram",
    "other": "Other",
}


def normalize_platform(raw: Optional[str]) -> PlatformType:
    if not raw or not str(raw).strip():
        return "Other"
    key = str(raw).strip().lower()
    if key in PLATFORM_ALIASES:
        return PLATFORM_ALIASES[key]
    for canonical in ("X", "YouTube", "Reddit", "Instagram", "Facebook", "TikTok", "Discord", "Telegram", "Other"):
        if canonical.lower() == key:
            return canonical  # type: ignore[return-value]
    return "Other"


ActionType = Literal["ALLOW", "WARN", "REMOVE", "ESCALATE"]
ReportStatusType = Literal["PENDING", "PROCESSED", "ESCALATED", "REVIEWED", "DISMISSED"]
ModuleNameType = Literal["toxicity", "hate_speech", "spam", "sensitive", "violence"]


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)


class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    email: str = Field(..., min_length=5, max_length=255)
    full_name: str = Field(..., min_length=2, max_length=128)
    password: str = Field(..., min_length=6, max_length=128)


class UserOut(BaseModel):
    id: int
    username: str
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class ReportCreateRequest(BaseModel):
    platform: PlatformType
    external_content_id: str = Field(..., min_length=1, max_length=128)
    content_text: str = Field(..., min_length=1, max_length=10000)
    report_reason: Optional[str] = Field(default=None, max_length=255)
    reporter_ref: str = Field(default="anon-reporter", min_length=2, max_length=128)
    reporter_credibility: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    auto_analyze: bool = True

    @field_validator("content_text", "external_content_id", "reporter_ref")
    @classmethod
    def strip_non_empty(cls, v: str) -> str:
        cleaned = v.strip()
        if not cleaned:
            raise ValueError("Field cannot be empty or whitespace only.")
        return cleaned


class ReportStatusUpdateRequest(BaseModel):
    status: ReportStatusType
    reason: Optional[str] = Field(default=None, max_length=500)


class BatchReportItem(BaseModel):
    platform: PlatformType = "Other"
    external_content_id: Optional[str] = Field(default=None, max_length=128)
    content_text: str = Field(..., min_length=1, max_length=10000)
    report_reason: Optional[str] = Field(default=None, max_length=255)
    reporter_ref: Optional[str] = Field(default=None, max_length=128)

    @field_validator("platform", mode="before")
    @classmethod
    def coerce_platform(cls, v: Any) -> PlatformType:
        return normalize_platform(str(v) if v is not None else None)


class BatchReportRequest(BaseModel):
    items: List[BatchReportItem] = Field(..., min_length=1, max_length=100)


class ModelPredictionOut(BaseModel):
    id: int
    classifier_name: str
    predicted_label: str
    confidence: float
    is_violation: bool
    probabilities_json: Dict[str, Any]
    detected_sublabels_json: List[str]
    thresholds_json: Optional[Dict[str, Any]] = None
    model_version: str
    latency_ms: float
    created_at: datetime

    model_config = {"from_attributes": True}


class SeverityPredictionOut(BaseModel):
    id: int
    severity_level: str
    severity_score: float
    probabilities_json: Dict[str, float]
    feature_vector_json: Dict[str, float]
    contextual_guard_applied: bool
    model_version: str
    created_at: datetime

    model_config = {"from_attributes": True}


class ModerationDecisionOut(BaseModel):
    id: int
    recommended_action: str
    final_action: str
    confidence_summary: float
    requires_human_review: bool
    review_triggers_json: List[str]
    reasons_json: List[str]
    explanation_text: str
    thresholds_snapshot_json: Dict[str, Any]
    policy_section: Optional[str] = None
    policy_title: Optional[str] = None
    mapped_policies_json: Optional[List[Dict[str, Any]]] = None
    is_overridden: bool
    decided_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class ModeratorReviewOut(BaseModel):
    id: int
    report_id: int
    reviewer_id: int
    action_taken: str
    previous_recommended_action: str
    is_override: bool
    corrected_category: Optional[str] = None
    moderator_comment: Optional[str] = None
    justification: str
    reviewed_at: datetime

    model_config = {"from_attributes": True}


class ReportSummaryOut(BaseModel):
    id: int
    report_code: str
    content_id: int
    submitted_by_user_id: Optional[int] = None
    platform: str
    external_content_id: str
    content_text: str
    report_reason: str
    reporter_ref: str
    reporter_credibility: Optional[float]
    report_count: int
    status: str
    priority_score: float
    is_duplicate: bool
    report_trust_score: Optional[float] = None
    credibility_details_json: Optional[Dict[str, Any]] = None
    created_at: datetime
    updated_at: datetime
    severity_level: Optional[str] = None
    severity_score: Optional[float] = None
    recommended_action: Optional[str] = None
    final_action: Optional[str] = None
    requires_human_review: bool = False
    violation_categories: List[str] = Field(default_factory=list)
    policy_section: Optional[str] = None
    policy_title: Optional[str] = None
    max_confidence: Optional[float] = None


class BulkImportResponse(BaseModel):
    filename: str
    file_format: Literal["csv", "json", "batch"]
    total_imported: int
    escalated_count: int
    avg_trust_score: float
    counts_by_action: Dict[str, int]
    counts_by_platform: Dict[str, int]
    items: List[ReportSummaryOut]


class ReportDetailOut(ReportSummaryOut):
    model_predictions: List[ModelPredictionOut] = Field(default_factory=list)
    severity_prediction: Optional[SeverityPredictionOut] = None
    moderation_decision: Optional[ModerationDecisionOut] = None
    reviews: List[ModeratorReviewOut] = Field(default_factory=list)


class PaginatedReportsOut(BaseModel):
    items: List[ReportSummaryOut]
    total: int
    page: int
    page_size: int


class AnalyzeTextRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=10000)
    report_count: int = Field(default=1, ge=1, le=10000)
    reporter_credibility: float = Field(default=0.65, ge=0.0, le=1.0)
    repeated_reporting_pattern: float = Field(default=0.0, ge=0.0, le=1.0)
    recent_spike_count: int = Field(default=1, ge=1, le=10000)
    reporter_recent_burst_count: int = Field(default=1, ge=1, le=10000)
    platform: Optional[str] = Field(default="X", max_length=32)
    report_reason: Optional[str] = Field(default=None, max_length=255)


class ModeratorDecisionRequest(BaseModel):
    action_taken: ActionType
    justification: str = Field(..., min_length=3, max_length=2000)
    moderator_comment: Optional[str] = Field(default=None, max_length=2000)
    corrected_category: Optional[str] = Field(default=None, max_length=64)
    feedback_target_module: Optional[str] = Field(default=None, max_length=64)
    feedback_corrected_label: Optional[str] = Field(default=None, max_length=64)


class AuditLogOut(BaseModel):
    id: int
    report_id: Optional[int]
    entity_type: str
    entity_id: str
    actor_id: Optional[int]
    actor_name: str
    event_type: str
    previous_status: Optional[str]
    new_status: Optional[str]
    details_json: Dict[str, Any]
    created_at: datetime

    model_config = {"from_attributes": True}


class FeedbackCreateRequest(BaseModel):
    review_id: int
    target_module: str = Field(..., min_length=2, max_length=64)
    original_label: str = Field(..., min_length=1, max_length=64)
    corrected_label: str = Field(..., min_length=1, max_length=64)


class FeedbackRecordOut(BaseModel):
    id: int
    review_id: int
    report_id: int
    content_text: str
    target_module: str
    original_label: str
    corrected_label: str
    is_reviewed: bool
    is_validated: bool
    dataset_version: Optional[str]
    used_in_retraining: bool
    created_at: datetime

    model_config = {"from_attributes": True}


class RetrainRequest(BaseModel):
    target_module: Literal["severity", "toxicity", "hate_speech", "spam", "sensitive", "violence"] = "severity"
    dataset_version: Optional[str] = Field(default=None, max_length=64)
    auto_promote_if_better: bool = False


class ModelVersionOut(BaseModel):
    id: int
    module_name: str
    version_tag: str
    artifact_path: str
    metrics_json: Dict[str, Any]
    dataset_version: Optional[str]
    is_production: bool
    validation_status: str
    approved_by: Optional[int]
    notes: Optional[str]
    trained_at: datetime

    model_config = {"from_attributes": True}


class ThresholdsUpdateRequest(BaseModel):
    low_confidence_threshold: Optional[float] = Field(default=None, ge=0.1, le=0.95)
    warn_confidence_threshold: Optional[float] = Field(default=None, ge=0.1, le=0.95)
    auto_remove_confidence_threshold: Optional[float] = Field(default=None, ge=0.5, le=0.99)
    disagreement_escalation_threshold: Optional[float] = Field(default=None, ge=0.1, le=0.99)
    high_report_volume_escalation: Optional[int] = Field(default=None, ge=1, le=1000)
