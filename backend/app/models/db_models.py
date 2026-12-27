"""Normalized relational database models (10 core tables) for PostgreSQL."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import (
    Boolean,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.database.session import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    full_name: Mapped[str] = mapped_column(String(128), nullable=False)
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False, default="moderator", index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    reviews: Mapped[List["ModeratorReview"]] = relationship(back_populates="reviewer")


class ReportedContent(Base):
    __tablename__ = "reported_content"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    platform: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    external_content_id: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    content_text: Mapped[str] = mapped_column(Text, nullable=False)
    content_hash: Mapped[str] = mapped_column(String(64), unique=True, nullable=False, index=True)
    report_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    first_reported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    last_reported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    reports: Mapped[List["Report"]] = relationship(back_populates="content", cascade="all, delete-orphan")

    __table_args__ = (
        Index("ix_reported_content_platform_ext", "platform", "external_content_id"),
    )


class Report(Base):
    __tablename__ = "reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    report_code: Mapped[str] = mapped_column(String(48), unique=True, nullable=False, index=True)
    content_id: Mapped[int] = mapped_column(ForeignKey("reported_content.id", ondelete="CASCADE"), nullable=False, index=True)
    submitted_by_user_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    platform: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    report_reason: Mapped[str] = mapped_column(String(255), nullable=False)
    reporter_ref: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    reporter_credibility: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="PENDING", index=True)
    priority_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0, index=True)
    is_duplicate: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    report_trust_score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    credibility_details_json: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    content: Mapped["ReportedContent"] = relationship(back_populates="reports")
    model_predictions: Mapped[List["ModelPrediction"]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )
    severity_prediction: Mapped[Optional["SeverityPrediction"]] = relationship(
        back_populates="report", uselist=False, cascade="all, delete-orphan"
    )
    moderation_decision: Mapped[Optional["ModerationDecision"]] = relationship(
        back_populates="report", uselist=False, cascade="all, delete-orphan"
    )
    reviews: Mapped[List["ModeratorReview"]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )
    audit_logs: Mapped[List["AuditLog"]] = relationship(
        back_populates="report", cascade="all, delete-orphan"
    )


class ModelPrediction(Base):
    __tablename__ = "model_predictions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id", ondelete="CASCADE"), nullable=False, index=True)
    content_id: Mapped[int] = mapped_column(ForeignKey("reported_content.id", ondelete="CASCADE"), nullable=False, index=True)
    classifier_name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    predicted_label: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    confidence: Mapped[float] = mapped_column(Float, nullable=False)
    is_violation: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    probabilities_json: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False)
    detected_sublabels_json: Mapped[List[str]] = mapped_column(JSON, nullable=False, default=list)
    thresholds_json: Mapped[Optional[Dict[str, Any]]] = mapped_column(JSON, nullable=True)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    latency_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    report: Mapped["Report"] = relationship(back_populates="model_predictions")


class SeverityPrediction(Base):
    __tablename__ = "severity_predictions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    severity_level: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    severity_score: Mapped[float] = mapped_column(Float, nullable=False)
    probabilities_json: Mapped[Dict[str, float]] = mapped_column(JSON, nullable=False)
    feature_vector_json: Mapped[Dict[str, float]] = mapped_column(JSON, nullable=False)
    contextual_guard_applied: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    model_version: Mapped[str] = mapped_column(String(64), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    report: Mapped["Report"] = relationship(back_populates="severity_prediction")


class ModerationDecision(Base):
    __tablename__ = "moderation_decisions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    recommended_action: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    final_action: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    confidence_summary: Mapped[float] = mapped_column(Float, nullable=False)
    requires_human_review: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    review_triggers_json: Mapped[List[str]] = mapped_column(JSON, nullable=False, default=list)
    reasons_json: Mapped[List[str]] = mapped_column(JSON, nullable=False, default=list)
    explanation_text: Mapped[str] = mapped_column(Text, nullable=False)
    thresholds_snapshot_json: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False)
    policy_section: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    policy_title: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    mapped_policies_json: Mapped[Optional[List[Dict[str, Any]]]] = mapped_column(JSON, nullable=True)
    is_overridden: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    decided_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    report: Mapped["Report"] = relationship(back_populates="moderation_decision")
    reviews: Mapped[List["ModeratorReview"]] = relationship(back_populates="decision")


class ModeratorReview(Base):
    __tablename__ = "moderator_reviews"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id", ondelete="CASCADE"), nullable=False, index=True)
    decision_id: Mapped[int] = mapped_column(ForeignKey("moderation_decisions.id", ondelete="CASCADE"), nullable=False, index=True)
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True)
    action_taken: Mapped[str] = mapped_column(String(32), nullable=False)
    previous_recommended_action: Mapped[str] = mapped_column(String(32), nullable=False)
    is_override: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    corrected_category: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    moderator_comment: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    justification: Mapped[str] = mapped_column(Text, nullable=False)
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    report: Mapped["Report"] = relationship(back_populates="reviews")
    decision: Mapped["ModerationDecision"] = relationship(back_populates="reviews")
    reviewer: Mapped["User"] = relationship(back_populates="reviews")
    feedback_records: Mapped[List["FeedbackRecord"]] = relationship(back_populates="review")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    report_id: Mapped[Optional[int]] = mapped_column(ForeignKey("reports.id", ondelete="CASCADE"), nullable=True, index=True)
    entity_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    entity_id: Mapped[str] = mapped_column(String(64), nullable=False)
    actor_id: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_name: Mapped[str] = mapped_column(String(128), nullable=False, default="system")
    event_type: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    previous_status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    new_status: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    details_json: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    report: Mapped[Optional["Report"]] = relationship(back_populates="audit_logs")


class FeedbackRecord(Base):
    __tablename__ = "feedback_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    review_id: Mapped[int] = mapped_column(ForeignKey("moderator_reviews.id", ondelete="CASCADE"), nullable=False, index=True)
    report_id: Mapped[int] = mapped_column(ForeignKey("reports.id", ondelete="CASCADE"), nullable=False, index=True)
    content_text: Mapped[str] = mapped_column(Text, nullable=False)
    target_module: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    original_label: Mapped[str] = mapped_column(String(64), nullable=False)
    corrected_label: Mapped[str] = mapped_column(String(64), nullable=False)
    is_reviewed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True, index=True)
    is_validated: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    dataset_version: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    used_in_retraining: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    review: Mapped["ModeratorReview"] = relationship(back_populates="feedback_records")


class ModelVersion(Base):
    __tablename__ = "model_versions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    module_name: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    version_tag: Mapped[str] = mapped_column(String(64), nullable=False)
    artifact_path: Mapped[str] = mapped_column(String(512), nullable=False)
    metrics_json: Mapped[Dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    dataset_version: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    is_production: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, index=True)
    validation_status: Mapped[str] = mapped_column(String(32), nullable=False, default="BASELINE")
    approved_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    notes: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    trained_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)

    __table_args__ = (
        UniqueConstraint("module_name", "version_tag", name="uq_model_module_version"),
    )
