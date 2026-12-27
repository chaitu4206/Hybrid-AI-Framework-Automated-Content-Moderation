"""Application configuration loaded from environment variables."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "Hybrid AI Content Moderation Framework"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "dev-hybrid-moderation-secret-key-change-in-production"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480

    DATABASE_URL: str = "postgresql+psycopg2://postgres:postgres@localhost:5432/content_moderation"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"

    MODEL_REGISTRY_DIR: str = str(PROJECT_ROOT / "ml" / "model_registry")
    SEVERITY_MODEL_PATH: str = str(PROJECT_ROOT / "ml" / "severity" / "artifacts" / "severity_rf.joblib")
    DECISION_CONFIG_PATH: str = str(PROJECT_ROOT / "ml" / "decision_engine" / "thresholds.json")
    RETRAINING_DIR: str = str(PROJECT_ROOT / "ml" / "retraining")
    ENABLE_MODEL_LAZY_LOAD: bool = True
    ML_DEVICE: str = "auto"

    @property
    def cors_origins_list(self) -> List[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
