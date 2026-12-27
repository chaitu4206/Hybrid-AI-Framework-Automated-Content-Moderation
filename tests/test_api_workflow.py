"""End-to-end API, DB, HITL moderation, auditing, analytics, and retraining tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.models.db_models import AuditLog, FeedbackRecord, ModerationDecision, Report
from ml.retraining.retrainer import validate_feedback_batch


def _auth_header(client: TestClient, username: str = "admin", password: str = "Admin@123"):
    resp = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def test_unauthenticated_access_rejected(client: TestClient):
    resp = client.get("/api/v1/reports")
    assert resp.status_code == 401


def test_full_moderation_lifecycle_hitl_audit_and_retraining(client: TestClient, db_session: Session):
    headers = _auth_header(client, "admin", "Admin@123")

    # Verify /auth/me
    me = client.get("/api/v1/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["username"] == "admin"

    # 1. Submit spam report (real BERT inference + RF severity + Decision Engine)
    create_resp = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "platform": "YouTube",
            "external_content_id": "yt-cmt-101",
            "content_text": "WINNER! Claim your free cash prize now at http://bit.ly/claim-prize!",
            "report_reason": "Commercial spam",
            "reporter_ref": "reporter-a",
            "reporter_credibility": 0.85,
            "auto_analyze": True,
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    report_data = create_resp.json()
    report_id = report_data["id"]
    assert len(report_data["model_predictions"]) == 5
    assert report_data["severity_prediction"] is not None
    assert report_data["moderation_decision"] is not None

    # 2. Submit duplicate report on same content -> increments report_count & marks duplicate
    dup_resp = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "platform": "YouTube",
            "external_content_id": "yt-cmt-101",
            "content_text": "WINNER! Claim your free cash prize now at http://bit.ly/claim-prize!",
            "report_reason": "Repeated spam link",
            "reporter_ref": "reporter-b",
            "reporter_credibility": 0.70,
            "auto_analyze": True,
        },
    )
    assert dup_resp.status_code == 201
    dup_data = dup_resp.json()
    assert dup_data["is_duplicate"] is True
    assert dup_data["report_count"] == 2

    # 3. Search & filter reports
    list_resp = client.get("/api/v1/reports?platform=YouTube&search=WINNER", headers=headers)
    assert list_resp.status_code == 200
    assert list_resp.json()["total"] == 2

    # 4. Human Moderator overrides AI decision and records reviewed severity feedback
    mod_headers = _auth_header(client, "moderator", "Moderator@123")
    review_resp = client.post(
        f"/api/v1/moderation/reports/{report_id}/override",
        headers=mod_headers,
        json={
            "action_taken": "REMOVE",
            "justification": "Confirmed deceptive phishing link targeting YouTube viewers.",
            "moderator_comment": "Verified spam campaign.",
            "feedback_target_module": "severity",
            "feedback_corrected_label": "Medium",
        },
    )
    assert review_resp.status_code == 200, review_resp.text
    reviewed = review_resp.json()
    assert reviewed["status"] == "REVIEWED"
    assert reviewed["moderation_decision"]["final_action"] == "REMOVE"
    assert len(reviewed["reviews"]) == 1

    # 5. Audit history contains full lifecycle events
    audit_resp = client.get(f"/api/v1/reports/{report_id}/audit", headers=headers)
    assert audit_resp.status_code == 200
    event_types = [e["event_type"] for e in audit_resp.json()]
    assert "REPORT_CREATED" in event_types
    assert "AI_CLASSIFICATION_COMPLETED" in event_types
    assert "SEVERITY_PREDICTED" in event_types
    assert "DECISION_GENERATED" in event_types
    assert "FEEDBACK_RECORDED" in event_types

    # 6. Analytics reflect real database records
    dash_resp = client.get("/api/v1/analytics/dashboard", headers=headers)
    assert dash_resp.status_code == 200
    assert dash_resp.json()["totals"]["total_reports"] == 2

    # 7. Unreviewed feedback cannot enter retraining dataset
    with pytest.raises(ValueError, match="has not been reviewed"):
        validate_feedback_batch(
            [{"id": 99, "is_reviewed": False, "is_validated": True, "target_module": "severity", "content_text": "x", "corrected_label": "Low"}],
            target_module="severity",
        )

    # 8. Controlled retraining for severity creates validated candidate version & promotes cleanly
    retrain_resp = client.post(
        "/api/v1/retraining/start",
        headers=headers,
        json={"target_module": "severity", "dataset_version": "test-v2", "auto_promote_if_better": False},
    )
    assert retrain_resp.status_code == 200, retrain_resp.text
    cand = retrain_resp.json()["model_version"]
    assert cand["validation_status"] == "VALIDATED"
    assert cand["is_production"] is False

    promote_resp = client.post(f"/api/v1/retraining/versions/{cand['id']}/promote", headers=headers)
    assert promote_resp.status_code == 200
    assert promote_resp.json()["is_production"] is True

    # 9. Thresholds settings update & validation
    bad_th = client.put(
        "/api/v1/settings/thresholds",
        headers=headers,
        json={"low_confidence_threshold": 0.90, "auto_remove_confidence_threshold": 0.70},
    )
    assert bad_th.status_code == 400
    good_th = client.put(
        "/api/v1/settings/thresholds",
        headers=headers,
        json={"low_confidence_threshold": 0.65, "auto_remove_confidence_threshold": 0.85},
    )
    assert good_th.status_code == 200

    # 10. Health, Live AI Analyze, Evaluation Summary, Queue, and Trends endpoints
    health_resp = client.get("/health")
    assert health_resp.status_code == 200
    assert health_resp.json()["severity_available"] is True

    analyze_resp = client.post(
        "/api/v1/ai/analyze",
        headers=headers,
        json={
            "text": "I really enjoyed this documentary on YouTube, very informative.",
            "report_count": 1,
            "reporter_credibility": 0.5,
            "repeated_reporting_pattern": 0.0,
        },
    )
    assert analyze_resp.status_code == 200
    analyze_json = analyze_resp.json()
    assert len(analyze_json["pipeline"]["predictions"]) == 5
    assert analyze_json["decision"]["recommended_action"] in ("ALLOW", "WARN", "REMOVE", "ESCALATE")
    assert analyze_json["severity"]["severity_level"] in ("Low", "Medium", "High")

    eval_resp = client.get("/api/v1/ai/evaluation", headers=headers)
    assert eval_resp.status_code == 200
    assert "classifiers" in eval_resp.json()

    queue_resp = client.get("/api/v1/moderation/queue", headers=headers)
    assert queue_resp.status_code == 200

    trends_resp = client.get("/api/v1/analytics/trends", headers=headers)
    assert trends_resp.status_code == 200
    assert len(trends_resp.json()["daily_trends"]) >= 1

    # 11. Validation edge cases: unsupported platform & multi-platform + bulk CSV/JSON import
    bad_report = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "platform": "UnsupportedSite123",
            "external_content_id": "bad-1",
            "content_text": "hello",
            "report_reason": "test",
            "reporter_ref": "r1",
        },
    )
    assert bad_report.status_code == 422

    # Multi-platform support (Reddit) + Pre-NLP credibility & Policy mapping
    reddit_report = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "platform": "Reddit",
            "external_content_id": "rd-post-77",
            "content_text": "Thank you for the clear tutorial on neural networks!",
            "reporter_ref": "r-reddit",
        },
    )
    assert reddit_report.status_code == 201, reddit_report.text
    rj = reddit_report.json()
    assert rj["platform"] == "Reddit"
    assert 0.0 <= rj["report_trust_score"] <= 1.0
    assert rj["policy_section"] == "Policy §0.0"

    # CSV & JSON bulk import review endpoint
    csv_bytes = (
        "platform,external_content_id,content_text\n"
        'Instagram,ig-csv-1,"Great educational video on science!"\n'
        'Discord,dc-csv-2,"URGENT! Free crypto giveaway http://scam.example.test"\n'
    ).encode("utf-8")
    csv_import = client.post(
        "/api/v1/reports/import",
        headers=headers,
        files={"file": ("batch.csv", csv_bytes, "text/csv")},
    )
    assert csv_import.status_code == 201, csv_import.text
    csv_res = csv_import.json()
    assert csv_res["total_imported"] == 2
    assert csv_res["counts_by_platform"]["Instagram"] == 1
    assert csv_res["counts_by_platform"]["Discord"] == 1

    json_bytes = (
        '[{"platform": "TikTok", "content_text": "You are a pathetic idiot and I will hurt you!"}]'
    ).encode("utf-8")
    json_import = client.post(
        "/api/v1/reports/import",
        headers=headers,
        files={"file": ("batch.json", json_bytes, "application/json")},
    )
    assert json_import.status_code == 201, json_import.text
    assert json_import.json()["total_imported"] == 1

    empty_text = client.post(
        "/api/v1/reports",
        headers=headers,
        json={
            "platform": "X",
            "external_content_id": "x-1",
            "content_text": "   ",
            "report_reason": "test",
            "reporter_ref": "r1",
        },
    )
    assert empty_text.status_code == 422

