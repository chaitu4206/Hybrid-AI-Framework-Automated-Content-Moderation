"""FastAPI entrypoint for the Hybrid AI Content Moderation Platform."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from backend.app.api import (
    routes_ai,
    routes_analytics,
    routes_auth,
    routes_moderation,
    routes_reports,
    routes_retraining,
)
from backend.app.core.config import get_settings
from backend.app.database.seed import seed_default_users
from backend.app.database.session import SessionLocal, init_db
from backend.app.services.ml_service import get_ml_service
from backend.app.services.retraining_service import ensure_baseline_model_versions


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    db = SessionLocal()
    try:
        seed_default_users(db)
        ml_service = get_ml_service()
        ensure_baseline_model_versions(db, ml_service)
    finally:
        db.close()
    yield


def create_app(init_on_startup: bool = True) -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.APP_NAME,
        version="1.0.0",
        description=(
            "Report-driven Hybrid AI Content Moderation Platform combining five BERT classifiers, "
            "Random Forest severity estimation, a rule-based Decision Engine, Human-in-the-Loop review, "
            "auditing, and controlled model retraining."
        ),
        lifespan=lifespan if init_on_startup else None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    api_prefix = "/api/v1"
    app.include_router(routes_auth.router, prefix=api_prefix)
    app.include_router(routes_reports.router, prefix=api_prefix)
    app.include_router(routes_ai.router, prefix=api_prefix)
    app.include_router(routes_moderation.router, prefix=api_prefix)
    app.include_router(routes_analytics.router, prefix=api_prefix)
    app.include_router(routes_retraining.router, prefix=api_prefix)

    # Serve generated evaluation visualizations (confusion matrices, feature importance plots)
    eval_dir = Path(__file__).resolve().parents[2] / "ml" / "evaluation" / "baseline_reports"
    severity_dir = Path(__file__).resolve().parents[2] / "ml" / "severity" / "artifacts"
    if eval_dir.exists():
        app.mount("/static/evaluation", StaticFiles(directory=str(eval_dir)), name="evaluation_static")
    if severity_dir.exists():
        app.mount("/static/severity", StaticFiles(directory=str(severity_dir)), name="severity_static")

    @app.get("/health", tags=["Health"])
    def health() -> Dict[str, Any]:
        ml_service = get_ml_service()
        return {
            "status": "ok",
            "app": settings.APP_NAME,
            "models": ml_service.pipeline.model_status(),
            "severity_available": ml_service.severity_scorer.is_available(),
        }

    return app


app = create_app()
