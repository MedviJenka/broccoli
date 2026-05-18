from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from broccoli.config import Config


def set_middleware(*, app: FastAPI) -> None:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=Config.ALLOWED_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
