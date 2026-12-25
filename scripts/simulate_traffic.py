"""Continuously push simulated traffic updates to a running server.

Usage:
    python scripts/simulate_traffic.py
    python scripts/simulate_traffic.py --url http://127.0.0.1:8000 --interval 30
    python scripts/simulate_traffic.py --once

The script calls POST /api/admin/simulate with the X-Admin-Key header and
relies on the server to broadcast each update over the /ws/traffic socket.
"""

import argparse
import sys
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.config import settings


def describe(route: dict) -> str:
    delay = route.get("delay_minutes") or 0
    delay_text = f"+{delay} min" if delay else "no delay"
    travel = route.get("travel_time_minutes")
    travel_text = f"{travel} min" if travel is not None else "unknown travel time"
    return (
        f"{route.get('name', 'Route')}: {route.get('status', 'UNKNOWN')} "
        f"({travel_text}, {delay_text})"
    )


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Simulate live traffic updates for the City Traffic app."
    )
    parser.add_argument(
        "--url",
        default="http://127.0.0.1:8000",
        help="Base URL of the running server (default: %(default)s).",
    )
    parser.add_argument(
        "--interval",
        type=int,
        default=settings.traffic_simulation_interval_seconds,
        help="Seconds between updates (default: %(default)s).",
    )
    parser.add_argument(
        "--once",
        action="store_true",
        help="Send a single update and exit.",
    )
    parser.add_argument(
        "--key",
        default=settings.admin_api_key,
        help="Admin API key (default: ADMIN_API_KEY from the environment).",
    )
    args = parser.parse_args()

    interval = max(1, args.interval)
    endpoint = args.url.rstrip("/") + "/api/admin/simulate"
    headers = {"X-Admin-Key": args.key}

    print(f"Simulating traffic every {interval}s against {endpoint}")
    if args.once:
        print("Sending one update…")

    with httpx.Client(timeout=10.0) as client:
        while True:
            stamp = time.strftime("%H:%M:%S")
            try:
                response = client.post(endpoint, headers=headers)
            except httpx.HTTPError as exc:
                print(f"[{stamp}] ERROR could not reach server: {exc}")
            else:
                if response.status_code == 200:
                    print(f"[{stamp}] OK {describe(response.json().get('route', {}))}")
                else:
                    print(
                        f"[{stamp}] HTTP {response.status_code}: "
                        f"{response.text.strip()}"
                    )

            if args.once:
                return 0

            try:
                time.sleep(interval)
            except KeyboardInterrupt:
                print("\nStopped.")
                return 0


if __name__ == "__main__":
    raise SystemExit(main())
