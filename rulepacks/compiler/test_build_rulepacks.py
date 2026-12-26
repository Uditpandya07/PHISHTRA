"""Signing-key handling in build-rulepacks.py. Run with: pytest rulepacks/compiler"""

from __future__ import annotations

import importlib.util
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey

SCRIPT = Path(__file__).with_name("build-rulepacks.py")
PUBLIC_SEED = b"phishtra-deterministic-key-seed!"
RELEASE_KEY = Ed25519PrivateKey.generate()

_spec = importlib.util.spec_from_file_location("build_rulepacks", SCRIPT)
compiler = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(compiler)


@pytest.fixture
def pack(tmp_path: Path) -> Path:
    (tmp_path / "samples").mkdir()
    (tmp_path / "samples" / "rules.json").write_text("{}", encoding="utf-8")
    return tmp_path / "out" / "rules.pack"


def _build(pack: Path, *flags: str, key_hex: str | None = None) -> subprocess.CompletedProcess[str]:
    env = {k: v for k, v in os.environ.items() if k != "PHISHTRA_SIGNING_KEY_HEX"}
    if key_hex is not None:
        env["PHISHTRA_SIGNING_KEY_HEX"] = key_hex
    samples = pack.parent.parent / "samples"
    return subprocess.run(
        [sys.executable, str(SCRIPT), "--input", str(samples), "--output", str(pack), *flags],
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )


def _verifies(pack: Path, public_key: Ed25519PublicKey) -> bool:
    manifest = json.loads(pack.read_text(encoding="utf-8"))
    try:
        public_key.verify(bytes.fromhex(manifest["signature"]), compiler.canonical_json(manifest))
    except InvalidSignature:
        return False
    return True


@pytest.mark.parametrize(
    "key_hex",
    [
        pytest.param(None, id="unset"),
        pytest.param("", id="empty"),
        pytest.param("ab" * 31, id="too-short"),
        pytest.param("ab" * 33, id="too-long"),
        pytest.param("zz" * 32, id="not-hex"),
        pytest.param(PUBLIC_SEED.hex(), id="the-public-seed"),
    ],
)
def test_refuses_to_sign_without_a_usable_key(pack: Path, key_hex: str | None) -> None:
    result = _build(pack, key_hex=key_hex)

    assert result.returncode != 0
    assert "PHISHTRA_SIGNING_KEY_HEX" in result.stderr
    assert "Traceback" not in result.stderr
    if key_hex:
        assert key_hex not in result.stdout + result.stderr
    assert not pack.exists()


def test_signs_with_the_configured_key(pack: Path) -> None:
    result = _build(pack, key_hex=RELEASE_KEY.private_bytes_raw().hex())

    assert result.returncode == 0, result.stderr
    assert _verifies(pack, RELEASE_KEY.public_key())


def test_development_key_needs_the_explicit_flag(pack: Path) -> None:
    result = _build(pack, "--dev-key")

    assert result.returncode == 0, result.stderr
    assert "development key" in result.stderr
    assert _verifies(pack, Ed25519PrivateKey.from_private_bytes(PUBLIC_SEED).public_key())
