"""Outside development the service refuses to start on missing or placeholder secrets."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest

from src.config import Settings

BACKEND_DIR = Path(__file__).resolve().parents[1]
SECRET_VARS = ("PG_LICENSING_SECRET_KEY", "PG_LICENSING_ADMIN_API_KEY")
REAL_SECRETS = {name: f"generated-value-for-{name.lower()}" for name in SECRET_VARS}


@pytest.fixture
def load_settings(monkeypatch: pytest.MonkeyPatch):
    """Load Settings from exactly the given environment, ignoring any local .env file."""

    def load(**env: str) -> Settings:
        for name in ("PG_LICENSING_ENVIRONMENT", *SECRET_VARS):
            monkeypatch.delenv(name, raising=False)
        for name, value in env.items():
            monkeypatch.setenv(name, value)
        return Settings(_env_file=None)

    return load


@pytest.mark.parametrize("bad_var", SECRET_VARS)
@pytest.mark.parametrize(
    "bad_value",
    [None, "", "   ", "change-me-in-production", "change-me-admin-key", "Change-Me-to-something"],
)
def test_refuses_an_unset_or_placeholder_secret(load_settings, bad_var: str, bad_value: str | None) -> None:
    [good_var] = set(SECRET_VARS) - {bad_var}
    env = {good_var: REAL_SECRETS[good_var]}
    if bad_value is not None:
        env[bad_var] = bad_value

    with pytest.raises(ValueError) as refusal:
        load_settings(**env)

    assert bad_var in str(refusal.value)
    # This text ends up in the server log, so it must not carry the secret that is set.
    assert good_var not in str(refusal.value)
    assert REAL_SECRETS[good_var] not in str(refusal.value)


@pytest.mark.parametrize("environment", ["production", "staging", ""])
def test_only_development_may_use_placeholders(load_settings, environment: str) -> None:
    with pytest.raises(ValueError):
        load_settings(PG_LICENSING_ENVIRONMENT=environment)

    load_settings(PG_LICENSING_ENVIRONMENT="development")


def test_real_secrets_are_accepted(load_settings) -> None:
    settings = load_settings(**REAL_SECRETS)

    assert settings.secret_key == REAL_SECRETS["PG_LICENSING_SECRET_KEY"]
    assert settings.admin_api_key == REAL_SECRETS["PG_LICENSING_ADMIN_API_KEY"]


def _start_service(cwd: Path, **env: str) -> subprocess.CompletedProcess[str]:
    """Import the ASGI app the way uvicorn does, in a clean process and a folder without a .env file."""
    inherited = {k: v for k, v in os.environ.items() if not k.startswith("PG_LICENSING_")}
    return subprocess.run(
        [sys.executable, "-c", "import src.main"],
        cwd=cwd,
        env={**inherited, "PYTHONPATH": str(BACKEND_DIR), **env},
        capture_output=True,
        text=True,
        timeout=60,
    )


def test_the_service_itself_does_not_start_without_secrets(tmp_path: Path) -> None:
    refused = _start_service(tmp_path)
    assert refused.returncode != 0
    for name in SECRET_VARS:
        assert name in refused.stderr

    started = _start_service(tmp_path, **REAL_SECRETS)
    assert started.returncode == 0, started.stderr
