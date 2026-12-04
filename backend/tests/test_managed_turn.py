import io
import json
from urllib.error import HTTPError

import pytest

from backend.app.config import Settings
from backend.app.voice import ice_config


def turnix_settings(**overrides):
    return Settings(
        "postgresql://test",
        voice_turnix_token="test-only-token",
        **overrides,
    )


def test_managed_credentials_are_short_lived_and_keep_provider_key_server_side(
    monkeypatch,
):
    def response(request, timeout):
        assert request.full_url == "https://turnix.io/api/v1/credentials/ice"
        assert request.get_header("Authorization") == "Bearer test-only-token"
        assert json.loads(request.data) == {"ttl": 1800}
        assert timeout == 4
        return io.BytesIO(
            json.dumps(
                {
                    "iceServers": [
                        {
                            "urls": ["turns:us-west.turnix.io:443?transport=tcp"],
                            "username": "short-lived-user",
                            "credential": "short-lived-credential",
                        }
                    ]
                }
            ).encode()
        )

    monkeypatch.setattr("backend.app.voice.urlopen", response)
    settings = turnix_settings(voice_public_enabled=True)
    assert settings.voice_available("PUBLIC") and settings.relay_only("PUBLIC")
    servers = ice_config(settings, "player", relay_only=True)
    assert servers == [
        {
            "urls": ["turns:us-west.turnix.io:443?transport=tcp"],
            "username": "short-lived-user",
            "credential": "short-lived-credential",
        }
    ]
    assert "test-only-token" not in repr(settings)


def test_public_relay_mode_stays_off_until_turn_is_configured():
    settings = Settings("postgresql://test", voice_public_enabled=True)
    assert settings.voice_available("PRIVATE")
    assert not settings.voice_available("PUBLIC")


def test_managed_turn_errors_do_not_expose_details(monkeypatch):
    def failed(request, timeout):
        raise HTTPError(request.full_url, 429, "test-only-token", {}, None)

    monkeypatch.setattr("backend.app.voice.urlopen", failed)
    with pytest.raises(
        RuntimeError, match="^Managed TURN credentials are unavailable[.]$"
    ):
        ice_config(turnix_settings(), "player", relay_only=True)


def test_private_stun_works_without_contacting_turnix(monkeypatch):
    def fail_if_called(*_args, **_kwargs):
        pytest.fail("Private direct voice must not contact the relay")

    monkeypatch.setattr("backend.app.voice.urlopen", fail_if_called)
    stun = "stun:stun.l.google.com:19302"
    settings = turnix_settings(voice_stun_urls=(stun,))
    assert ice_config(settings, "player") == [{"urls": [stun]}]


def test_production_disallows_direct_public_voice(monkeypatch):
    monkeypatch.setenv("CODEMAFIA_ENV", "production")
    monkeypatch.setenv("CODEMAFIA_RELEASE_CHALLENGES_FILE", "/test/challenges.json")
    monkeypatch.setenv("CODEMAFIA_VOICE_PUBLIC_RELAY_ONLY", "false")
    with pytest.raises(ValueError, match="Production public voice requires relay-only"):
        Settings.from_env()
