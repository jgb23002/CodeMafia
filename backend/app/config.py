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
    public_bots_enabled: bool = False
    public_bot_delays: tuple[int, ...] = (3, 5, 7)
    bot_solve_probability: float = 0.55
    # Challenge try rule: PER_PLAYER (team rule, default) or TEAM_SHARED (Gabriella's PROPOSED rule).
    challenge_try_rule: str = "PER_PLAYER"
    voice_enabled: bool = True
    voice_public_enabled: bool = False
    voice_stun_urls: tuple[str, ...] = ()
    voice_turn_urls: tuple[str, ...] = ()
    voice_turn_secret: str = field(default="", repr=False)
    voice_relay_only: bool = False
    voice_public_relay_only: bool = True
    voice_turnix_token: str = field(default="", repr=False)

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
        if (
            len(self.public_bot_delays) != 3
            or tuple(sorted(set(self.public_bot_delays))) != self.public_bot_delays
            or not 1 <= self.public_bot_delays[0] <= self.public_bot_delays[-1] <= 60
        ):
            raise ValueError(
                "Bot fill delays require three increasing whole seconds from 1 to 60."
            )
        if not 0 <= self.bot_solve_probability <= 1:
            raise ValueError("Bot solve probability must be between 0 and 1.")
        if self.challenge_try_rule not in ("PER_PLAYER", "TEAM_SHARED"):
            raise ValueError(
                "CODEMAFIA_CHALLENGE_TRY_RULE must be PER_PLAYER or TEAM_SHARED."
            )
        if self.voice_turnix_token and self.voice_turn_urls:
            raise ValueError("Configure one TURN credential provider.")
        if self.voice_relay_only and not self.turn_configured:
            raise ValueError("Relay-only voice requires TURN.")

    @property
    def turn_configured(self) -> bool:
        return bool(self.voice_turn_urls or self.voice_turnix_token)

    def relay_only(self, mode: str) -> bool:
        return self.voice_relay_only or (
            mode == "PUBLIC" and self.voice_public_relay_only
        )

    def voice_available(self, mode: str) -> bool:
        return (
            self.voice_enabled
            and (mode != "PUBLIC" or self.voice_public_enabled)
            and (not self.relay_only(mode) or self.turn_configured)
        )

    @classmethod
    def from_env(cls) -> "Settings":
        load_dotenv(Path(__file__).resolve().parents[2] / ".env", override=False)
        environment = os.environ.get("CODEMAFIA_ENV", "development")
        if environment not in {"development", "production"}:
            raise ValueError("CODEMAFIA_ENV must be development or production.")
        release_file = os.environ.get("CODEMAFIA_RELEASE_CHALLENGES_FILE")
        if environment == "production" and not release_file:
            raise ValueError("Production requires a private challenge file.")
        public_relay_only = _flag("CODEMAFIA_VOICE_PUBLIC_RELAY_ONLY", True)
        if environment == "production" and not public_relay_only:
            raise ValueError("Production public voice requires relay-only transport.")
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
            public_bots_enabled=_flag("CODEMAFIA_PUBLIC_BOTS_ENABLED", False),
            public_bot_delays=tuple(
                map(int, os.getenv("CODEMAFIA_PUBLIC_BOT_DELAYS", "3,5,7").split(","))
            ),
            bot_solve_probability=float(
                os.getenv("CODEMAFIA_BOT_SOLVE_PROBABILITY", "0.55")
            ),
            challenge_try_rule=os.getenv("CODEMAFIA_CHALLENGE_TRY_RULE", "PER_PLAYER")
            .strip()
            .upper(),
            voice_enabled=_flag("CODEMAFIA_VOICE_ENABLED", True),
            voice_public_enabled=_flag("CODEMAFIA_VOICE_PUBLIC_ENABLED", False),
            voice_stun_urls=_urls("CODEMAFIA_VOICE_STUN_URLS"),
            voice_turn_urls=_urls("CODEMAFIA_VOICE_TURN_URLS"),
            voice_turn_secret=os.getenv("CODEMAFIA_VOICE_TURN_SECRET", ""),
            voice_relay_only=_flag("CODEMAFIA_VOICE_RELAY_ONLY", False),
            voice_public_relay_only=public_relay_only,
            voice_turnix_token=os.getenv("CODEMAFIA_VOICE_TURNIX_TOKEN", ""),
        )
