"""Run with uvicorn backend.app.main:create_app --factory --env-file .env."""

from contextlib import asynccontextmanager

import psycopg
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException

from backend.app.challenges import ChallengeService, create_challenge_router
from backend.app.challenges.postgres import PostgresChallengeRepository
from backend.app.config import Settings
from backend.app.database import Database
from backend.app.db.migrations import current_version, latest_version
from backend.app.db.seeds import check_release_challenges
from backend.app.errors import (
    error_response,
    http_error,
    unexpected_error,
    validation_error,
)
from backend.app.game.postgres import PostgresGameRepository
from backend.app.game.router import create_game_router
from backend.app.game.service import GameService
from backend.app.matches import MatchRepository
from backend.app.matchmaking import (
    AdmissionLimit,
    Matchmaking,
    create_matchmaking_router,
)
from backend.app.middleware import RequestLimitsMiddleware
from backend.app.results import ResultsService, create_results_router
from backend.app.sessions import (
    SessionService,
    create_deck_router,
    create_session_router,
)
from backend.app.sessions.postgres import PostgresRepository
from backend.app.voice import create_voice_router


def create_app(
    settings: Settings | None = None, *, database: Database | None = None
) -> FastAPI:
    settings = settings or Settings.from_env()
    database = database or Database(settings.database_url)

    @asynccontextmanager
    async def lifespan(app):
        try:
            await run_in_threadpool(database.check)
            if await run_in_threadpool(current_version, database) != latest_version():
                raise RuntimeError("Schema version mismatch.")
            if settings.release_challenges_file:
                await run_in_threadpool(
                    check_release_challenges, database, settings.release_challenges_file
                )
        except (psycopg.Error, RuntimeError):
            raise RuntimeError(
                "Database is unavailable, migrations are missing, or release content is not seeded. Run the documented database setup."
            ) from None
        yield

    app = FastAPI(title="CodeMafia", version="0.1.0", lifespan=lifespan)
    app.state.database = database
    session_repository = PostgresRepository(database)
    session_service = SessionService(session_repository)
    challenge_service = ChallengeService(
        PostgresChallengeRepository(database), try_rule=settings.challenge_try_rule
    )
    results_service = ResultsService(session_repository, MatchRepository(database))
    game_service = GameService(
        PostgresGameRepository(database),
        timings=settings.phase_timings,
        voice_enabled=settings.voice_available("PRIVATE"),
        public_voice_enabled=settings.voice_available("PUBLIC"),
        bot_challenges=challenge_service,
        bot_solve_probability=settings.bot_solve_probability,
    )
    admission_limit = AdmissionLimit()
    matchmaking = Matchmaking(
        session_repository,
        enabled=settings.public_matchmaking_enabled,
        bot_delays=settings.public_bot_delays if settings.public_bots_enabled else (),
    )
    app.include_router(create_session_router(lambda: session_service, admission_limit))
    app.include_router(create_deck_router(lambda: session_service))
    app.include_router(create_matchmaking_router(matchmaking, admission_limit))
    app.include_router(create_voice_router(database, settings))
    app.include_router(create_challenge_router(lambda: challenge_service))
    app.include_router(create_results_router(lambda: results_service))
    app.include_router(create_game_router(lambda: game_service))
    app.add_exception_handler(HTTPException, http_error)
    app.add_exception_handler(RequestValidationError, validation_error)
    app.add_exception_handler(Exception, unexpected_error)
    app.add_middleware(RequestLimitsMiddleware, max_body_bytes=settings.max_body_bytes)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(settings.cors_origins),
        allow_credentials=False,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.get("/health", tags=["operations"])
    def health():
        try:
            database.check()
            version = current_version(database)
            if version != latest_version():
                raise RuntimeError("Schema version mismatch.")
        except (psycopg.Error, RuntimeError):
            return error_response(503, "SERVICE_UNAVAILABLE", "Database is not ready.")
        return {"status": "ok", "database": "ok", "schema_version": version}

    return app
