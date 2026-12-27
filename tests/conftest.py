"""Pytest fixtures for isolated database and FastAPI integration testing."""

from __future__ import annotations

from pathlib import Path
import sys
from typing import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from backend.app.database.seed import seed_default_users
from backend.app.database.session import Base, build_engine, get_db
from backend.app.main import create_app
from backend.app.services.ml_service import MLOrchestratorService, get_ml_service
from backend.app.services.retraining_service import ensure_baseline_model_versions


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_file = tmp_path / "test_moderation.db"
    engine = build_engine(f"sqlite:///{db_file}")
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, expire_on_commit=False)
    db = TestingSessionLocal()
    try:
        seed_default_users(db)
        yield db
    finally:
        db.close()
        engine.dispose()


@pytest.fixture()
def ml_service() -> MLOrchestratorService:
    return get_ml_service()


@pytest.fixture()
def client(db_session: Session, ml_service: MLOrchestratorService) -> Generator[TestClient, None, None]:
    ensure_baseline_model_versions(db_session, ml_service)
    app = create_app(init_on_startup=False)

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_ml_service] = lambda: ml_service

    with TestClient(app) as c:
        yield c
