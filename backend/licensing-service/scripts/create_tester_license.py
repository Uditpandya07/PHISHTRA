#!/usr/bin/env python3
"""Create a tester license key and record tester info.

Usage:
    python scripts/create_tester_license.py \\
        --api-url http://localhost:8080 \\
        --admin-key dev-admin-key-change-in-production \\
        --name "Alice" \\
        --email "alice@example.com" \\
        --tier browser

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
        description="Create a tester license key for PhishGuard AI",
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
        "--name",
        required=True,
        help="Tester's full name",
    )
    parser.add_argument(
        "--email",
        required=True,
        help="Tester's email address",
    )
    parser.add_argument(
        "--tier",
        default="browser",
        choices=["browser", "android", "desktop", "ios"],
        help="Product tier for the license (default: browser)",
    )
    parser.add_argument(
        "--notes",
        default="",
        help="Optional notes about this tester (e.g., 'Friend from college')",
    )
    args = parser.parse_args()

    # Build notes string with tester info
    notes = args.notes or f"Tester: {args.name} <{args.email}>"

    # Generate license key
    url = f"{args.api_url.rstrip('/')}/api/v1/licenses/generate"
    payload = {"product_tier": args.tier, "notes": notes}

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
        sys.exit(1)
    except requests.exceptions.RequestException as e:
        print(f"❌ Request failed: {e}")
        sys.exit(1)

    data = response.json()

    print()
    print("=" * 60)
    print("  ✅ LICENSE KEY GENERATED")
    print("=" * 60)
    print(f"  Tester:       {args.name}")
    print(f"  Email:        {args.email}")
    print(f"  License Key:  {data['license_key']}")
    print(f"  Tier:         {args.tier}")
    print(f"  Status:       {data['status']}")
    print(f"  Notes:        {notes}")
    print("=" * 60)
    print()
    print("📋 Share this key with the tester.")
    print("   The key activates a 30-day license upon first use.")
    print()


if __name__ == "__main__":
    main()
