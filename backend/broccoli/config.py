import os


class Config:
    API_VERSION: str = os.getenv("API_VERSION", "v1")
    APP_ENV: str = os.getenv("APP_ENV", "development")
    MAX_DAILY_LIMIT: int = int(os.getenv("MAX_DAILY_LIMIT", "100"))
    SECRET_KEY: str = os.getenv("SECRET_KEY", "")
    ALLOWED_ORIGINS: list[str] = os.getenv(
        "ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:9090"
    ).split(",")
