#!/usr/bin/env python3
"""List all tester licenses from the licensing service.

Usage:
    python scripts/list_testers.py \\
        --api-url http://localhost:8080 \\
        --admin-key dev-admin-key-change-in-production \\
        [--status active] \\
        [--limit 100]

Requires: requests (pip install requests)
"""

from __future__ import annotations

import argparse
import sys
from datetime import datetime, timezone

try:
    import requests
except ImportError:
    print("❌ Missing 'requests' library. Install with: pip install requests")
    sys.exit(1)


def format_dt(dt_str: str | None) -> str:
    """Format a datetime string for display."""
    if not dt_str:
        return "—"
    try:
        dt = datetime.fromisoformat(dt_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.strftime("%Y-%m-%d %H:%M UTC")
    except (ValueError, TypeError):
        return dt_str or "—"


def main() -> None:
    parser = argparse.ArgumentParser(
        description="List all tester licenses from PhishGuard licensing service",
    )
    parser.add_argument(
        "--api-url",
        required=True,
        help="Licensing service base URL (e.g., http://localhost:8080)",
    )
    parser.add_argument(
        "--admin-key",
        required=True,
        help="Admin API key for authentication",
    )
    parser.add_argument(
        "--status",
        default=None,
        choices=["active", "expired", "revoked", "regenerated"],
        help="Filter by license status (default: all)",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=100,
        help="Maximum number of licenses to return (default: 100)",
    )
    args = parser.parse_args()

    # Fetch licenses
    url = f"{args.api_url.rstrip('/')}/api/v1/licenses"
    params: dict[str, str | int] = {"limit": args.limit}
    if args.status:
        params["status"] = args.status

    try:
        response = requests.get(
            url,
            params=params,
            headers={"X-Admin-Key": args.admin_key},
            timeout=10,
        )
        response.raise_for_status()
    except requests.exceptions.ConnectionError:
        print(f"❌ Could not connect to {args.api_url}. Is the server running?")
        sys.exit(1)
    except requests.exceptions.HTTPError as e:
        print(f"❌ API error: {e}")
        if response.status_code == 403:
            print("   (Check your --admin-key)")
        sys.exit(1)
    except requests.exceptions.RequestException as e:
        print(f"❌ Request failed: {e}")
        sys.exit(1)

    licenses = response.json()

    if not licenses:
        print("📭 No licenses found.")
        if args.status:
            print(f"   (Filter: status={args.status})")
        return

    # Print summary
    print()
    print(f"📋 Found {len(licenses)} license(s)")
    if args.status:
        print(f"   Filter: status={args.status}")
    print()

    # Print table header
    header = f"{'Key':<40} {'Tier':<10} {'Status':<12} {'Days':<5} {'Device':<20} {'Notes'}"
    print(header)
    print("-" * len(header))

    for lic in licenses:
        key = lic.get("license_key", "?")[:36]
        tier = lic.get("product_tier", "?")
        status = lic.get("status", "?")
        days = lic.get("days_remaining", "—")
        device = lic.get("device_name") or lic.get("device_fingerprint_hash", "—")[:18] + "…" if lic.get("device_fingerprint_hash") else "—"
        notes = (lic.get("notes") or "")[:40]

        print(f"{key:<40} {tier:<10} {status:<12} {str(days):<5} {device:<20} {notes}")

    print()
    print("=" * 60)
    print(f"  Total: {len(licenses)} license(s)")
    print("=" * 60)
    print()


if __name__ == "__main__":
    main()
