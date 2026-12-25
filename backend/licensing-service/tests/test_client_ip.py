"""Which address get_client_ip settles on for a given peer, header and proxy list."""

from __future__ import annotations

from pathlib import Path

import pytest
from fastapi import Request

from src import client_ip, main
from src.config import Settings, settings

SERVICE_ROOT = Path(__file__).resolve().parents[1]


def _request(peer: str | None, *forwarded_for: str) -> Request:
    return Request(
        {
            "type": "http",
            "client": (peer, 50000) if peer else None,
            "headers": [(b"x-forwarded-for", value.encode()) for value in forwarded_for],
        }
    )


@pytest.mark.parametrize(
    "trusted, peer, forwarded_for, expected",
    [
        pytest.param("", "192.0.2.1", [], "192.0.2.1", id="direct"),
        pytest.param("", "192.0.2.1", ["198.51.100.1"], "192.0.2.1", id="no-proxy-configured"),
        pytest.param("10.0.0.0/8", "192.0.2.1", ["198.51.100.1"], "192.0.2.1", id="bypasses-proxy"),
        pytest.param("10.0.0.2", "10.0.0.2", ["203.0.113.7"], "203.0.113.7", id="one-proxy"),
        pytest.param(
            "10.0.0.2", "10.0.0.2", ["198.51.100.1, 203.0.113.7"], "203.0.113.7", id="forged-prefix"
        ),
        pytest.param(
            "10.0.0.0/8, 192.0.2.5",
            "10.0.0.2",
            ["198.51.100.1, 203.0.113.7, 192.0.2.5"],
            "203.0.113.7",
            id="two-proxies",
        ),
        pytest.param(
            "10.0.0.2", "10.0.0.2", ["198.51.100.1", "203.0.113.7"], "203.0.113.7", id="separate-header-lines"
        ),
        pytest.param("10.0.0.2", "10.0.0.2", [], "10.0.0.2", id="proxy-without-header"),
        pytest.param("10.0.0.2", "10.0.0.2", ["not-an-ip"], "10.0.0.2", id="unreadable-entry"),
        pytest.param("10.0.0.0/8", "10.0.0.2", ["10.0.0.9"], "10.0.0.9", id="client-inside-proxy-range"),
        pytest.param("10.0.0.2", "::ffff:10.0.0.2", ["203.0.113.7"], "203.0.113.7", id="dual-stack-socket"),
        pytest.param("fd00::/8", "fd00::2", ["2001:0DB8::0007"], "2001:db8::7", id="ipv6"),
        pytest.param("10.0.0.2", None, ["198.51.100.1"], None, id="no-peer"),
    ],
)
def test_client_ip(
    monkeypatch: pytest.MonkeyPatch, trusted: str, peer: str | None, forwarded_for: list[str], expected: str | None
) -> None:
    monkeypatch.setattr(settings, "trusted_proxies", trusted)

    assert client_ip.get_client_ip(_request(peer, *forwarded_for)) == expected


def test_an_ignored_header_is_logged_once_per_peer(
    monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """Forgetting to configure the proxy puts every user on one IP, so the log has to say so."""
    monkeypatch.setattr(settings, "trusted_proxies", "")
    client_ip._warn_header_ignored.cache_clear()

    for _ in range(3):
        client_ip.get_client_ip(_request("172.18.0.2", "203.0.113.7"))
    client_ip.get_client_ip(_request("172.18.0.3"))

    [record] = caplog.records
    assert "172.18.0.2" in record.getMessage()
    assert "PG_LICENSING_TRUSTED_PROXIES" in record.getMessage()


def test_entry_point_turns_off_uvicorns_own_header_handling(monkeypatch: pytest.MonkeyPatch) -> None:
    """uvicorn can apply the header too, by its own rules, and would hand the helper a forged peer."""
    options: dict = {}
    monkeypatch.setattr("uvicorn.run", lambda _app, **kwargs: options.update(kwargs))

    main.main()

    assert options.get("proxy_headers") is False


@pytest.mark.parametrize("path", ["Dockerfile", "docker/docker-compose.dev.yml"])
def test_containers_turn_off_uvicorns_own_header_handling(path: str) -> None:
    assert "--no-proxy-headers" in (SERVICE_ROOT / path).read_text(encoding="utf-8")


def test_a_malformed_proxy_list_stops_startup() -> None:
    with pytest.raises(ValueError, match="trusted_proxies"):
        Settings(_env_file=None, environment="development", trusted_proxies="10.0.0.2, caddy")
