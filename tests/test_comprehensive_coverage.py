"""Exhaustive line-by-line coverage tests for every endpoint, RBAC rule, retraining path, and edge case."""

from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from ml.retraining.retrainer import retrain_bert_candidate


def _auth(client: TestClient, username: str, password: str):
    resp = client.post("/api/v1/auth/login", json={"username": username, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_auth_error_cases_and_logout(client: TestClient):
    bad_login = client.post("/api/v1/auth/login", json={"username": "admin", "password": "wrong"})
    assert bad_login.status_code == 401

    bad_token = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not-a-jwt"})
    assert bad_token.status_code == 401

    headers = _auth(client, "moderator", "Moderator@123")
    logout_resp = client.post("/api/v1/auth/logout", headers=headers)
    assert logout_resp.status_code == 200


def test_rbac_enforcement_and_404_handling(client: TestClient):
    analyst_headers = _auth(client, "analyst", "Analyst@123")
    admin_headers = _auth(client, "admin", "Admin@123")

    # 404 checks
    assert client.get("/api/v1/reports/999999", headers=admin_headers).status_code == 404
    assert client.patch("/api/v1/reports/999999/status", headers=admin_headers, json={"status": "DISMISSED"}).status_code == 404
    assert client.get("/api/v1/reports/999999/audit", headers=admin_headers).status_code == 404
    assert client.post("/api/v1/ai/classify/999999", headers=admin_headers).status_code == 404
    assert client.get("/api/v1/ai/reports/999999/predictions", headers=admin_headers).status_code == 404
    assert client.get("/api/v1/ai/reports/999999/severity", headers=admin_headers).status_code == 404
    assert client.get("/api/v1/ai/reports/999999/decision", headers=admin_headers).status_code == 404

    # Create a report without auto_analyze, then classify explicitly
    r = client.post(
        "/api/v1/reports",
        headers=admin_headers,
        json={
            "platform": "X",
            "external_content_id": "x-manual-1",
            "content_text": "You are stupid and ugly.",
            "report_reason": "Insult",
            "reporter_ref": "rep-1",
            "auto_analyze": False,
        },
    )
    assert r.status_code == 201
    rid = r.json()["id"]
    assert r.json()["status"] == "PENDING"
    assert r.json()["moderation_decision"] is None

    # Analyst cannot submit moderation decisions, feedback, retraining, or promote/update thresholds
    assert (
        client.post(
            f"/api/v1/moderation/reports/{rid}/decision",
            headers=analyst_headers,
            json={"action_taken": "ALLOW", "justification": "trying without role"},
        ).status_code
        == 403
    )
    assert (
        client.put(
            "/api/v1/settings/thresholds",
            headers=analyst_headers,
            json={"low_confidence_threshold": 0.65},
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/api/v1/retraining/start",
            headers=analyst_headers,
            json={"target_module": "severity"},
        ).status_code
        == 403
    )

    # Moderator cannot promote model versions or edit thresholds (admin only)
    mod_headers = _auth(client, "moderator", "Moderator@123")
    assert client.post("/api/v1/retraining/versions/1/promote", headers=mod_headers).status_code == 403
    assert client.put("/api/v1/settings/thresholds", headers=mod_headers, json={"low_confidence_threshold": 0.65}).status_code == 403

    # Manual AI classification endpoint
    cls_resp = client.post(f"/api/v1/ai/classify/{rid}", headers=admin_headers)
    assert cls_resp.status_code == 200
    assert len(cls_resp.json()["predictions"]) == 5

    # Individual AI inspection endpoints
    assert client.get(f"/api/v1/ai/reports/{rid}/predictions", headers=admin_headers).status_code == 200
    assert client.get(f"/api/v1/ai/reports/{rid}/severity", headers=admin_headers).status_code == 200
    assert client.get(f"/api/v1/ai/reports/{rid}/decision", headers=admin_headers).status_code == 200

    # Status update & queue filters
    for ft in ("high_severity", "low_confidence", "escalated", "pending", None):
        qs = f"?filter_type={ft}" if ft else ""
        q_resp = client.get(f"/api/v1/moderation/queue{qs}", headers=analyst_headers)
        assert q_resp.status_code == 200

    # Reports filtering across all query params
    f_resp = client.get(
        "/api/v1/reports?platform=X&category=toxicity&severity=Low&status=PROCESSED&action=WARN",
        headers=admin_headers,
    )
    assert f_resp.status_code == 200

    # Status patch
    patch_resp = client.patch(
        f"/api/v1/reports/{rid}/status",
        headers=admin_headers,
        json={"status": "DISMISSED", "reason": "Verified test dismissal"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["status"] == "DISMISSED"

    # Analytics & audit global routes
    assert client.get("/api/v1/analytics/violations", headers=admin_headers).status_code == 200
    assert client.get("/api/v1/analytics/severity", headers=admin_headers).status_code == 200
    logs = client.get(f"/api/v1/auditing/logs?report_id={rid}", headers=admin_headers)
    assert logs.status_code == 200
    assert len(logs.json()) >= 4

    # Static evaluation & severity plots
    assert client.get("/static/severity/feature_importance.png").status_code == 200
    assert client.get("/static/severity/confusion_matrix.png").status_code == 200
    assert client.get("/static/evaluation/spam_confusion_matrix.png").status_code == 200


def test_direct_feedback_and_bert_retraining_gates(client: TestClient, tmp_path: Path):
    admin_headers = _auth(client, "admin", "Admin@123")
    mod_headers = _auth(client, "moderator", "Moderator@123")

    r = client.post(
        "/api/v1/reports",
        headers=admin_headers,
        json={
            "platform": "X",
            "external_content_id": "x-fb-1",
            "content_text": "Free crypto giveaway click http://scam.example",
            "report_reason": "Spam",
            "reporter_ref": "rep-fb",
            "auto_analyze": True,
        },
    ).json()

    # Moderator approves decision
    rev = client.post(
        f"/api/v1/moderation/reports/{r['id']}/decision",
        headers=mod_headers,
        json={"action_taken": "WARN", "justification": "Confirmed spam warning."},
    )
    assert rev.status_code == 200
    review_id = rev.json()["reviews"][0]["id"]

    # Direct feedback endpoint
    fb_resp = client.post(
        "/api/v1/retraining/feedback",
        headers=mod_headers,
        json={
            "review_id": review_id,
            "target_module": "spam",
            "original_label": "HAM",
            "corrected_label": "SPAM",
        },
    )
    assert fb_resp.status_code == 201
    assert len(client.get("/api/v1/retraining/feedback?target_module=spam", headers=admin_headers).json()) >= 1

    # Retraining spam with < 4 feedback records must return REJECTED & cannot be promoted
    rej_resp = client.post(
        "/api/v1/retraining/start",
        headers=admin_headers,
        json={"target_module": "spam", "dataset_version": "insufficient-v1"},
    )
    assert rej_resp.status_code == 200
    cand = rej_resp.json()["model_version"]
    assert cand["validation_status"] == "REJECTED"
    assert client.post(f"/api/v1/retraining/versions/{cand['id']}/promote", headers=admin_headers).status_code == 400

    # Verify both single-label (spam) and multi-label (toxicity) BERT retraining functions run cleanly with >=4 samples
    project_root = Path(__file__).resolve().parents[1]
    registry_dir = project_root / "ml" / "model_registry"

    spam_samples = [
        {"id": i, "content_text": f"Win free cash {i} http://x.test", "target_module": "spam", "corrected_label": "SPAM", "is_reviewed": True, "is_validated": True}
        for i in range(4)
    ]
    spam_out = retrain_bert_candidate("spam", spam_samples, registry_dir, tmp_path / "rt_spam", "vtest-spam")
    assert spam_out["feedback_samples_used"] == 4
    assert spam_out["validation_status"] in ("VALIDATED", "REJECTED")

    tox_samples = [
        {"id": i, "content_text": f"You are an awful idiot {i}", "target_module": "toxicity", "corrected_label": "toxic,insult", "is_reviewed": True, "is_validated": True}
        for i in range(4)
    ]
    tox_out = retrain_bert_candidate("toxicity", tox_samples, registry_dir, tmp_path / "rt_tox", "vtest-tox")
    assert tox_out["feedback_samples_used"] == 4
    assert tox_out["validation_status"] in ("VALIDATED", "REJECTED")


def test_user_to_ai_escalation_to_human_moderator_workflow(client: TestClient):
    # 1. Register a new reporter user and also verify seeded demo 'user' login
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "username": "reporter2",
            "email": "reporter2@example.com",
            "full_name": "Reporter Two",
            "password": "Reporter@123",
        },
    )
    assert reg.status_code == 201, reg.text
    assert reg.json()["user"]["role"] == "user"

    user1_headers = _auth(client, "user", "User@123")
    user2_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    mod_headers = _auth(client, "moderator", "Moderator@123")

    # 2. Reporter 'user' submits a contextual/borderline violence report WITHOUT manual report_reason -> AI classifies & decides ESCALATE
    sub = client.post(
        "/api/v1/reports",
        headers=user1_headers,
        json={
            "platform": "YouTube",
            "external_content_id": "yt-esc-1",
            "content_text": "This historical documentary article discusses violent armed conflict and casualties in 1945.",
            "reporter_ref": "ignored-spoof",
            "auto_analyze": True,
        },
    )
    assert sub.status_code == 201, sub.text
    created = sub.json()
    assert created["reporter_ref"] == "user"
    assert created["report_reason"].startswith("AI Classified:")
    assert created["recommended_action"] == "ESCALATE"
    assert created["status"] == "ESCALATED"
    rid = created["id"]

    # 2b. Verify clean tutorial comment gets ALLOW automatically (not escalated!)
    clean_sub = client.post(
        "/api/v1/reports",
        headers=user1_headers,
        json={
            "platform": "YouTube",
            "external_content_id": "yt-clean-1",
            "content_text": "Thank you for the clear tutorial on neural networks and Python programming!",
            "reporter_ref": "user",
            "auto_analyze": True,
        },
    )
    assert clean_sub.status_code == 201
    assert clean_sub.json()["recommended_action"] == "ALLOW"
    assert clean_sub.json()["status"] == "PROCESSED"

    # 2c. Verify severe abusive threat gets REMOVE automatically (not escalated!)
    severe_sub = client.post(
        "/api/v1/reports",
        headers=user1_headers,
        json={
            "platform": "X",
            "external_content_id": "x-severe-1",
            "content_text": "You are a pathetic idiot and I swear I am going to hurt you if you ever reply again.",
            "reporter_ref": "user",
            "auto_analyze": True,
        },
    )
    assert severe_sub.status_code == 201
    assert severe_sub.json()["recommended_action"] == "REMOVE"
    assert severe_sub.json()["severity_level"] == "High"
    assert severe_sub.json()["status"] == "PROCESSED"

    # 3. User 'user' sees their own 3 reports; 'reporter2' cannot see 'user's report; 'user' gets 403 on moderator queue
    assert client.get("/api/v1/reports", headers=user1_headers).json()["total"] == 3
    assert client.get("/api/v1/reports", headers=user2_headers).json()["total"] == 0
    assert client.get(f"/api/v1/reports/{rid}", headers=user2_headers).status_code == 403
    assert client.get("/api/v1/moderation/queue", headers=user1_headers).status_code == 403
    assert client.get("/api/v1/analytics/dashboard", headers=user1_headers).status_code == 403

    # 4. Human Moderator views escalated queue, inspects report, and completes review
    esc_queue = client.get("/api/v1/moderation/queue?filter_type=escalated", headers=mod_headers)
    assert esc_queue.status_code == 200
    assert any(item["id"] == rid for item in esc_queue.json()["items"])

    rev = client.post(
        f"/api/v1/moderation/reports/{rid}/decision",
        headers=mod_headers,
        json={
            "action_taken": "ALLOW",
            "justification": "Educational historical documentary discussion, not a real threat.",
        },
    )
    assert rev.status_code == 200
    assert rev.json()["status"] == "REVIEWED"
    assert rev.json()["moderation_decision"]["final_action"] == "ALLOW"

    # 5. Original reporter 'user' now sees final moderator decision ALLOW
    user_view = client.get(f"/api/v1/reports/{rid}", headers=user1_headers)
    assert user_view.status_code == 200
    assert user_view.json()["status"] == "REVIEWED"
    assert user_view.json()["final_action"] == "ALLOW"


def test_seed_sample_users_and_reports_idempotent(db_session):
    from backend.app.models.db_models import Report, User

    users = db_session.query(User).all()
    usernames = {u.username for u in users}
    assert {"user", "alice_reporter", "bob_reporter", "moderator", "admin", "analyst"}.issubset(usernames)
    assert db_session.query(Report).count() == 0


def test_batch_reports_and_csv_json_exports(client: TestClient):
    mod_headers = _auth(client, "moderator", "Moderator@123")
    user_headers = _auth(client, "user", "User@123")

    # Reporter user cannot call batch or exports
    assert (
        client.post(
            "/api/v1/reports/batch",
            headers=user_headers,
            json={"items": [{"platform": "X", "content_text": "hello world"}]},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/reports/export?fmt=csv", headers=user_headers).status_code == 403
    assert client.get("/api/v1/auditing/export?fmt=json", headers=user_headers).status_code == 403

    # Moderator runs batch analysis of 2 posts
    batch_resp = client.post(
        "/api/v1/reports/batch",
        headers=mod_headers,
        json={
            "items": [
                {"platform": "YouTube", "content_text": "Great Python lesson, thank you!"},
                {"platform": "X", "content_text": "URGENT! Claim free cash at http://spam.test!"},
            ]
        },
    )
    assert batch_resp.status_code == 201, batch_resp.text
    assert len(batch_resp.json()) == 2

    # CSV and JSON exports for reports & audit logs
    rep_csv = client.get("/api/v1/reports/export?fmt=csv", headers=mod_headers)
    assert rep_csv.status_code == 200
    assert "text/csv" in rep_csv.headers["content-type"]
    assert "report_code,platform" in rep_csv.text

    rep_json = client.get("/api/v1/reports/export?fmt=json", headers=mod_headers)
    assert rep_json.status_code == 200
    assert len(rep_json.json()) == 2

    aud_csv = client.get("/api/v1/auditing/export?fmt=csv", headers=mod_headers)
    assert aud_csv.status_code == 200
    assert "event_type,actor_name" in aud_csv.text

    aud_json = client.get("/api/v1/auditing/export?fmt=json", headers=mod_headers)
    assert aud_json.status_code == 200
    assert len(aud_json.json()) >= 2



