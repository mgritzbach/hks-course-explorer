"""Verify the published public snapshot and bundle it as an outage fallback."""
import argparse
import hashlib
import json
import re
import time
from pathlib import Path
from urllib.parse import urlsplit

import requests


# Cloudflare may publish the correct manifest before every content-addressed
# asset has reached the serving edge. Give the entire verification pass one
# shared retry budget, rather than multiplying retries by the dataset count.
RETRYABLE_READ_STATUSES = {404, 408, 425, 429, 500, 502, 503, 504}


class ReadinessBudget:
    def __init__(self, attempts, pause=time.sleep):
        if not isinstance(attempts, int) or not 1 <= attempts <= 12:
            raise ValueError("Publication readiness attempts must be between 1 and 12")
        self.remaining = attempts - 1
        self.pause = pause

    def wait(self, message, response=None):
        if not self.remaining:
            return False
        self.remaining -= 1
        delay = 5
        if response is not None:
            retry_after = response.headers.get("Retry-After", "")
            if str(retry_after).isdigit():
                delay = min(max(delay, int(retry_after)), 30)
        print(message, flush=True)
        self.pause(delay)
        return True


def read_public_file(url, request_get, budget):
    while True:
        try:
            response = request_get(url, timeout=30, headers={"Cache-Control": "no-cache"})
        except requests.exceptions.SSLError:
            raise
        except (requests.ConnectionError, requests.Timeout):
            if budget.wait("Waiting for public catalogue file after a transient connection failure"):
                continue
            raise
        if response.status_code in RETRYABLE_READ_STATUSES and budget.wait(
            f"Waiting for public catalogue file (HTTP {response.status_code})", response
        ):
            continue
        response.raise_for_status()
        return response


def read_manifest(base_url, expected_manifest, request_get=requests.get, attempts=1, pause=time.sleep, *, budget=None):
    budget = budget if budget is not None else ReadinessBudget(attempts, pause)
    while True:
        response = read_public_file(f"{base_url}/manifest.json", request_get, budget)
        manifest = response.json()
        if expected_manifest is None or manifest == expected_manifest:
            return manifest
        if not budget.wait("Waiting for the exact published catalogue manifest"):
            raise ValueError("Published manifest is not the exact candidate being verified")


def copy_snapshot(base_url, output, request_get=requests.get, expected_manifest=None, readiness_attempts=1, *, pause=time.sleep):
    url = urlsplit(base_url)
    if url.scheme != "https" or not url.hostname.endswith(".pages.dev") or url.username or url.query or url.fragment or url.path not in ("", "/"):
        raise ValueError("Expected a public HTTPS Pages snapshot origin")
    base_url = base_url.rstrip("/")
    budget = ReadinessBudget(readiness_attempts, pause)
    manifest = read_manifest(base_url, expected_manifest, request_get, budget=budget)
    entries = manifest.get("datasets", {})
    if manifest.get("schema") != 1 or not all(name in entries for name in ("history", "credits", "terms")):
        raise ValueError("Invalid snapshot manifest")
    if entries["history"]["count"] < 5000 or entries["terms"]["count"] < 285:
        raise ValueError("Incomplete public snapshot")
    output = Path(output)
    for entry in entries.values():
        if not re.fullmatch(r"snapshots/[a-f0-9]{64}\.json", entry["path"]):
            raise ValueError("Unsafe snapshot path")
        reply = read_public_file(f"{base_url}/{entry['path']}", request_get, budget)
        content = reply.content
        if len(content) != entry["bytes"] or hashlib.sha256(content).hexdigest() != entry["sha256"]:
            raise ValueError("Published snapshot checksum differs from its manifest")
        rows = json.loads(content)
        if not isinstance(rows, list) or len(rows) != entry["count"] or len({row["id"] for row in rows}) != len(rows):
            raise ValueError("Published snapshot has incomplete or duplicate rows")
        destination = output / entry["path"]
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_bytes(content)
    output.mkdir(parents=True, exist_ok=True)
    (output / "manifest.json").write_text(json.dumps(manifest, separators=(",", ":")), encoding="utf-8")
    print(json.dumps({"verified_version": manifest["version"], "datasets": len(entries)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--expected-manifest", type=Path)
    parser.add_argument("--readiness-attempts", type=int, choices=range(1, 13), default=1)
    arguments = parser.parse_args()
    expected = json.loads(arguments.expected_manifest.read_text(encoding="utf-8")) if arguments.expected_manifest else None
    copy_snapshot(arguments.url, arguments.output, expected_manifest=expected,
                  readiness_attempts=arguments.readiness_attempts)
