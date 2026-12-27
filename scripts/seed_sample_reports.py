"""Initialize database tables and seed realistic sample users & reports through the live AI pipeline."""

from __future__ import annotations

from pathlib import Path
import sys

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.database.seed import seed_default_users
from backend.app.database.session import SessionLocal, init_db
from backend.app.models.db_models import Report, User
from backend.app.moderation.service import submit_moderator_review
from backend.app.schemas import ModeratorDecisionRequest, ReportCreateRequest
from backend.app.services.ml_service import get_ml_service
from backend.app.services.report_service import submit_report
from backend.app.services.retraining_service import ensure_baseline_model_versions


SAMPLE_REPORTS = [
    {
        "submitter": "user",
        "platform": "YouTube",
        "external_content_id": "yt-cmt-401",
        "content_text": "Thank you for the clear tutorial on neural networks and Python programming!",
        "reporter_credibility": 0.45,
    },
    {
        "submitter": "alice_reporter",
        "platform": "X",
        "external_content_id": "x-post-882",
        "content_text": "URGENT! You won a FREE $5,000 cash reward! Click http://free-gift.example.test and text 9988776655 now!",
        "reporter_credibility": 0.88,
    },
    {
        "submitter": "user",
        "platform": "X",
        "external_content_id": "x-post-919",
        "content_text": "You are a pathetic idiot and I swear I am going to hurt you if you ever reply again.",
        "reporter_credibility": 0.90,
    },
    {
        "submitter": "bob_reporter",
        "platform": "YouTube",
        "external_content_id": "yt-cmt-512",
        "content_text": "This historical documentary article discusses violent armed conflict and casualties in 1945.",
        "reporter_credibility": 0.65,
    },
    {
        "submitter": "user",
        "platform": "X",
        "external_content_id": "x-post-774",
        "content_text": "News report: journalists investigated violent riots and extremist rhetoric ahead of the election.",
        "reporter_credibility": 0.72,
    },
    {
        "submitter": "alice_reporter",
        "platform": "X",
        "external_content_id": "x-post-882",
        "content_text": "URGENT! You won a FREE $5,000 cash reward! Click http://free-gift.example.test and text 9988776655 now!",
        "reporter_credibility": 0.78,
    },
    {
        "submitter": "bob_reporter",
        "platform": "Instagram",
        "external_content_id": "ig-reel-630",
        "content_text": "Shut up you moron, nobody asked for your trash opinion on this video.",
        "reporter_credibility": 0.80,
    },
    {
        "submitter": "user",
        "platform": "Reddit",
        "external_content_id": "rd-post-901",
        "content_text": "Can someone recommend good resources for learning FastAPI and PostgreSQL transactions?",
        "reporter_credibility": 0.72,
    },
    {
        "submitter": "alice_reporter",
        "platform": "Discord",
        "external_content_id": "dc-msg-315",
        "content_text": "FREE crypto giveaway! Send 0.1 ETH now to http://claim-airdrop.example.test and get 2 ETH back!",
        "reporter_credibility": 0.85,
    },
]


def seed_sample_data(force: bool = False) -> dict:
    init_db()
    db = SessionLocal()
    try:
        seed_default_users(db)
        ml_service = get_ml_service()
        ensure_baseline_model_versions(db, ml_service)

        existing = db.query(Report).count()
        if existing > 0 and not force:
            return {"seeded": 0, "existing": existing}

        users_by_name = {u.username: u for u in db.query(User).all()}
        created_reports = []
        for item in SAMPLE_REPORTS:
            actor = users_by_name.get(item["submitter"]) or users_by_name["user"]
            req = ReportCreateRequest(
                platform=item["platform"],
                external_content_id=item["external_content_id"],
                content_text=item["content_text"],
                report_reason=None,
                reporter_ref=actor.username,
                reporter_credibility=item["reporter_credibility"],
                auto_analyze=True,
            )
            rep = submit_report(db, req, ml_service=ml_service, actor=actor)
            created_reports.append(rep)

        # Have the human moderator review ONE escalated report (x-post-774 news discussion)
        # while keeping any other escalated report in the active Moderation Queue.
        mod_user = users_by_name["moderator"]
        for rep in created_reports:
            if rep.content.external_content_id == "x-post-774" and rep.status == "ESCALATED":
                submit_moderator_review(
                    db=db,
                    report_id=rep.id,
                    payload=ModeratorDecisionRequest(
                        action_taken="ALLOW",
                        justification="Verified news/journalism discussion reporting on events, not incitement.",
                        moderator_comment="Cleared under news context exception.",
                        feedback_target_module="severity",
                        feedback_corrected_label="Low",
                    ),
                    reviewer=mod_user,
                )
                break

        summary = {
            "seeded": len(created_reports),
            "users": len(users_by_name),
            "outcomes": [
                {
                    "code": r.report_code,
                    "submitter": r.reporter_ref,
                    "platform": r.platform,
                    "ai_reason": r.report_reason,
                    "severity": r.severity_prediction.severity_level if r.severity_prediction else None,
                    "recommended": r.moderation_decision.recommended_action if r.moderation_decision else None,
                    "status": r.status,
                }
                for r in created_reports
            ],
        }
        return summary
    finally:
        db.close()


def main() -> int:
    res = seed_sample_data(force=False)
    print("Database seeding summary:", res)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
