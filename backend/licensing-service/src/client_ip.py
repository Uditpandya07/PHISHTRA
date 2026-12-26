"""Client IP lookup shared by rate limiting, free-trial claims, downloads and support tickets."""

from __future__ import annotations

import logging
from functools import lru_cache
from ipaddress import IPv4Address, IPv6Address, ip_address

from fastapi import Request

from src.config import parse_networks, settings

logger = logging.getLogger(__name__)


def get_client_ip(request: Request) -> str | None:
    """Return the address a request came from, or None if the server reports no peer.

    Clients can put anything in X-Forwarded-For, so it is read only when the connecting
    peer is listed in PG_LICENSING_TRUSTED_PROXIES. Each proxy appends the address it was
    called from, so the header is followed from the right for as long as the address
    reached is itself a trusted proxy. Whatever is left of that point may be forged.
    """
    if request.client is None:
        return None
    client = _parse_ip(request.client.host)
    if client is None:
        return request.client.host

    # A proxy may add its own header line instead of extending the client's.
    forwarded_for = ",".join(request.headers.getlist("x-forwarded-for"))
    if forwarded_for and not _is_trusted_proxy(client):
        _warn_header_ignored(str(client))

    hops = forwarded_for.split(",")
    while hops and _is_trusted_proxy(client):
        previous = _parse_ip(hops.pop())
        if previous is None:
            break
        client = previous
    return str(client)


def _parse_ip(value: str) -> IPv4Address | IPv6Address | None:
    try:
        address = ip_address(value.strip())
    except ValueError:
        return None
    # Dual-stack sockets report IPv4 peers as ::ffff:192.0.2.1.
    return getattr(address, "ipv4_mapped", None) or address


def _is_trusted_proxy(address: IPv4Address | IPv6Address) -> bool:
    return any(address in network for network in parse_networks(settings.trusted_proxies))


@lru_cache(maxsize=256)  # Logs each peer once rather than on every request.
def _warn_header_ignored(peer: str) -> None:
    logger.warning(
        "Ignoring X-Forwarded-For from %s. If that is your reverse proxy, add it to "
        "PG_LICENSING_TRUSTED_PROXIES; until then all its users share one IP address, "
        "and with it one rate limit and one free trial.",
        peer,
    )
