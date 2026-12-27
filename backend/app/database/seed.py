"""Database seeding for default demo users (reporters, moderator, admin, analyst)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from backend.app.core.security import hash_password
from backend.app.models.db_models import User


DEFAULT_USERS = [
    ("user", "user@moderation.local", "Community Reporter", "User@123", "user"),
    ("alice_reporter", "alice@moderation.local", "Alice Verma (Reporter)", "User@123", "user"),
    ("bob_reporter", "bob@moderation.local", "Bob Sharma (Reporter)", "User@123", "user"),
    ("moderator", "moderator@moderation.local", "Human Moderator", "Moderator@123", "moderator"),
    ("admin", "admin@moderation.local", "Lead Moderation Admin", "Admin@123", "admin"),
    ("analyst", "analyst@moderation.local", "Policy Quality Analyst", "Analyst@123", "analyst"),
]


def seed_default_users(db: Session) -> None:
    existing_usernames = {u.username for u in db.query(User.username).all()}
    added = False
    for username, email, full_name, raw_pw, role in DEFAULT_USERS:
        if username not in existing_usernames:
            db.add(
                User(
                    username=username,
                    email=email,
                    full_name=full_name,
                    hashed_password=hash_password(raw_pw),
                    role=role,
                    is_active=True,
                )
            )
            added = True
    if added:
        db.commit()
