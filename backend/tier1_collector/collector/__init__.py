"""Tier 1 Local Collector.

A privacy-first, two-tier AIOps observability collector that:
  - Samples live system telemetry (psutil) OR ingests an organizer's simulated stream.
  - Strips sensitive data behind a strict local privacy/allow-list gate.
  - Persists every event to a local SQLite outbox (``local_buffer.db``) that is
    resilient to Tier 2 outages, retrying delivery automatically.
"""

__version__ = "1.0.0"
