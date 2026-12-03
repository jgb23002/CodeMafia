"""Environment configuration. Never include the database URL in diagnostics."""

import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

from backend.app.game.rules import PhaseTimings


def _urls(name: str) -> tuple[str, ...]:
    return tuple(
        value.strip() for value in os.getenv(name, "").split(",") if value.strip()
    )


def _flag(name: str, default: bool) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    if value.lower() not in {"true", "false"}:
        raise ValueError(f"{name} must be true or false.")
    return value.lower() == "true"


@dataclass(frozen=True)
class Settings:
    database_url: str = field(repr=False)
    cors_origins: tuple[str, ...] = (
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    )
    max_body_bytes: int = 16384
    phase_timings: PhaseTimings = field(default_factory=PhaseTimings)
    release_challenges_file: Path | None = field(default=None, repr=False)

    public_matchmaking_enabled: bool = True
    voice_enabled: bool = True
    voice_stun_urls: tuple[str, ...] = ()
    voice_turn_urls: tuple[str, ...] = ()
    voice_turn_secret: str = field(default="", repr=False)
    voice_relay_only: bool = False

    def __post_init__(self):
        if not self.database_url:
            raise ValueError("CODEMAFIA_DATABASE_URL is required.")
        if not 1024 <= self.max_body_bytes <= 1048576:
            raise ValueError(
                "CODEMAFIA_MAX_BODY_BYTES must be between 1024 and 1048576."
            )
        if "*" in self.cors_origins:
            raise ValueError("Configure explicit frontend origins instead of '*'.")

        if any(not url.startswith(("stun:", "stuns:")) for url in self.voice_stun_urls):
            raise ValueError("Voice STUN URLs must start with stun: or stuns:.")
        if any(not url.startswith(("turn:", "turns:")) for url in self.voice_turn_urls):
            raise ValueError("Voice TURN URLs must start with turn: or turns:.")
        if bool(self.voice_turn_urls) != bool(self.voice_turn_secret):
            raise ValueError("Voice TURN URLs and secret must be configured together.")
        if self.voice_relay_only and not self.voice_turn_urls:
            raise ValueError("Relay-only voice requires TURN.")

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)
        environment = os.environ.get("CODEMAFIA_ENV", "development")
        if environment not in {"development", "production"}:
            raise ValueError("CODEMAFIA_ENV must be development or production.")
        release_file = os.environ.get("CODEMAFIA_RELEASE_CHALLENGES_FILE")
        if environment == "production" and not release_file:
            raise ValueError("Production requires a private challenge file.")
        return cls(
            database_url=os.environ.get("CODEMAFIA_DATABASE_URL", ""),
            cors_origins=tuple(
                origin.strip()
                for origin in os.environ.get(
                    "CODEMAFIA_CORS_ORIGINS",
                    "http://localhost:5173,http://127.0.0.1:5173",
                ).split(",")
                if origin.strip()
            ),
            max_body_bytes=int(os.environ.get("CODEMAFIA_MAX_BODY_BYTES", "16384")),
            phase_timings=PhaseTimings.from_env(),
            release_challenges_file=Path(release_file) if release_file else None,
            public_matchmaking_enabled=_flag(
                "CODEMAFIA_PUBLIC_MATCHMAKING_ENABLED", True
            ),
            voice_enabled=_flag("CODEMAFIA_VOICE_ENABLED", True),
            voice_stun_urls=_urls("CODEMAFIA_VOICE_STUN_URLS"),
            voice_turn_urls=_urls("CODEMAFIA_VOICE_TURN_URLS"),
            voice_turn_secret=os.getenv("CODEMAFIA_VOICE_TURN_SECRET", ""),
            voice_relay_only=_flag("CODEMAFIA_VOICE_RELAY_ONLY", False),
        )
