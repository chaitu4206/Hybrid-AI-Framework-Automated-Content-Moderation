"""SQLAlchemy database engine, session factory, and transaction helpers."""

from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.app.core.config import get_settings


class Base(DeclarativeBase):
    pass


def build_engine(database_url: str):
    connect_args = {}
    if database_url.startswith("sqlite"):
        connect_args["check_same_thread"] = False
        return create_engine(database_url, connect_args=connect_args, future=True)
    return create_engine(
        database_url,
        pool_pre_ping=True,
        pool_size=10,
        max_overflow=20,
        future=True,
    )


_settings = get_settings()
engine = build_engine(_settings.DATABASE_URL)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_schema_migrations(target_engine) -> None:
    """Idempotently add new columns to existing SQLite/Postgres databases without losing data."""
    from sqlalchemy import inspect, text

    inspector = inspect(target_engine)
    existing_tables = set(inspector.get_table_names())
    migrations = [
        ("reports", "report_trust_score", "FLOAT"),
        ("reports", "credibility_details_json", "JSON"),
        ("moderation_decisions", "policy_section", "VARCHAR(64)"),
        ("moderation_decisions", "policy_title", "VARCHAR(255)"),
        ("moderation_decisions", "mapped_policies_json", "JSON"),
    ]
    with target_engine.begin() as conn:
        for table_name, col_name, col_type in migrations:
            if table_name not in existing_tables:
                continue
            cols = {c["name"] for c in inspector.get_columns(table_name)}
            if col_name not in cols:
                conn.execute(text(f"ALTER TABLE {table_name} ADD COLUMN {col_name} {col_type}"))


def init_db(target_engine=None) -> None:
    from backend.app.models import db_models  # noqa: F401
    eng = target_engine or engine
    Base.metadata.create_all(bind=eng)
    ensure_schema_migrations(eng)
