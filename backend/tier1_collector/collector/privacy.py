"""Strict local privacy & allow-list gate.

Tier 1's core privacy contract:

* Raw log text is **dropped entirely** — it never leaves the collector.
* Sensitive patterns (passwords, tokens, bearer auth, secret keys, internal
  IPs) are stripped/redacted from any free-form text.
* The real hostname is never sent; a SHA-256 hash is used as a pseudonymous
  ``source_id``.
* Only the fields in :data:`collector.config.ALLOWED_EGRESS_FIELDS` may leave.
"""

from __future__ import annotations

import hashlib
import ipaddress
import re
import socket
from typing import Any

from .config import ALLOWED_EGRESS_FIELDS

# --------------------------------------------------------------------------- #
# Sensitive pattern library
# --------------------------------------------------------------------------- #
_SENSITIVE_PATTERNS: list[re.Pattern[str]] = [
    # password=..., passwd=..., pwd=...
    re.compile(r"(?i)(password|passwd|pwd)\s*=\s*[^\s&;'\"<>]+"),
    # token=..., api_key=..., apikey=...
    re.compile(r"(?i)(token|api[_-]?key|secret|access[_-]?key)\s*=\s*[^\s&;'\"<>]+"),
    # Bearer <jwt/token>
    re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+"),
    # sk_live_... / pk_live_... / rk_live_... Stripe-style keys
    re.compile(r"(?i)\b[skrp]k_live_[A-Za-z0-9]{8,}"),
    # Common JWT
    re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"),
    # Authorization / Set-Cookie headers
    re.compile(r"(?i)(authorization|cookie|set-cookie)\s*[=:]\s*\S+"),
]

# Regex for RFC-1918 private / loopback / link-local IPs.
_PRIVATE_IP_RE = re.compile(
    r"\b(?:10(?:\.\d{1,3}){3}"
    r"|192\.168(?:\.\d{1,3}){2}"
    r"|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}"
    r"|127(?:\.\d{1,3}){3}"
    r"|169\.254(?:\.\d{1,3}){2}"
    r"|::1|fe80(?::[0-9a-fA-F]{1,4}){1,7})\b"
)


def redact_text(text: str) -> str:
    """Redact known-sensitive substrings from free-form text.

    Used for ``summary`` strings only; raw log text is dropped entirely so
    this is a belt-and-suspenders measure, not the primary control.
    """
    if not text:
        return text
    redacted = text
    for pattern in _SENSITIVE_PATTERNS:
        redacted = pattern.sub("[REDACTED]", redacted)
    redacted = _PRIVATE_IP_RE.sub("[internal-ip]", redacted)
    return redacted


def is_private_ip(ip_str: str) -> bool:
    """Return True if ``ip_str`` is a private/loopback/link-local address."""
    try:
        return ipaddress.ip_address(ip_str).is_private
    except ValueError:
        return False


def hash_source_id(hostname: str | None = None) -> str:
    """Return a pseudonymous ``source_id`` derived from the hostname.

    Format: ``host_<first 8 hex chars of SHA-256(hostname)>``.
    The raw hostname is never used in outbound payloads.
    """
    name = (hostname or socket.gethostname()).strip().lower()
    digest = hashlib.sha256(name.encode("utf-8")).hexdigest()
    return f"host_{digest[:8]}"


def apply_gate(raw_payload: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """Apply the local privacy/allow-list gate.

    Returns a tuple of ``(approved_egress_json, dropped_fields)``.

    * ``approved_egress_json`` contains only allow-listed, sanitised keys.
    * ``dropped_fields`` lists every key that was stripped from the payload,
      which is recorded for audit but never egressed.
    """
    approved: dict[str, Any] = {}
    dropped: list[str] = []

    for key, value in raw_payload.items():
        if key not in ALLOWED_EGRESS_FIELDS:
            dropped.append(key)
            continue

        if isinstance(value, str):
            value = redact_text(value)
        approved[key] = value

    return approved, dropped
