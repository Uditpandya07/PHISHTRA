#!/usr/bin/env python3
"""Revoke a tester's license key.

Usage:
    python scripts/revoke_tester_license.py \\
        --api-url http://localhost:8080 \\
        --admin-key dev-admin-key-change-in-production \\
        --license-key <uuid> \\
        --reason "Tester no longer active"

Requires: requests (pip install requests)
"""

from __future__ import annotations

import argparse
import sys

try:
    import requests
except ImportError:
    print("❌ Missing 'requests' library. Install with: pip install requests")
    sys.exit(1)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Revoke a tester's license key for PhishGuard AI",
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
        "--license-key",
        required=True,
        help="UUID of the license key to revoke",
    )
    parser.add_argument(
        "--reason",
        default="Tester access revoked",
        help="Reason for revocation (default: 'Tester access revoked')",
    )
    args = parser.parse_args()

    # Revoke license
    url = f"{args.api_url.rstrip('/')}/api/v1/licenses/revoke"
    payload = {
        "license_key": args.license_key,
        "reason": args.reason,
    }

    try:
        response = requests.post(
            url,
            json=payload,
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
        elif response.status_code == 404:
            print("   (License key not found — check the --license-key)")
        sys.exit(1)
    except requests.exceptions.RequestException as e:
        print(f"❌ Request failed: {e}")
        sys.exit(1)

    data = response.json()

    print()
    print("=" * 60)
    print("  ✅ LICENSE KEY REVOKED")
    print("=" * 60)
    print(f"  License Key:  {args.license_key}")
    print(f"  Reason:       {args.reason}")
    print(f"  Status:       {data.get('message', 'revoked')}")
    print("=" * 60)
    print()
    print("   The tester can no longer use this license key.")
    print("   If they need access again, generate a new key.")
    print()


if __name__ == "__main__":
    main()
