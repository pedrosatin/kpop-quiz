"""Read the lag Wikidata reports, with one light request and no retry.

The collector sends ``maxlag=5`` (``MAXLAG_SECONDS`` in ``mediawiki.py``), and
Wikidata refuses a request while its lag is above that, including the lag of
the query service (``Waiting for wdqs1``, type ``wikibase-queryservice``).
``maxlag=-1`` makes the API refuse any request the same way, so the refusal
carries the current ``lag`` in seconds, the same figure the collector's
requests are measured against. The request asks only for ``siteinfo`` and the
API refuses it before running it, so it costs one cheap answer of about 500
bytes.

``read_lag`` makes that request once, through ``open_url`` (timeout and
``User-Agent``), and raises :class:`LagProbeError` on any failure: network,
HTTP status, a body that is not JSON, or an answer without a numeric ``lag``.
Callers decide what a failed reading means.

``python -m kpop_scraping.wikidata_lag`` prints one reading as
``key=value`` lines, which the ``wikidata-lag`` workflow writes to its job
summary and artifact every hour. It exits 1 when the reading fails.

Importing the module opens no connection.
"""

from __future__ import annotations

import argparse
import json
import math
import ssl
import sys
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from http.client import HTTPException
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode

from .http_request import DEFAULT_USER_AGENT, ResponseRefusedError, open_url

WIKIDATA_API_URL = "https://www.wikidata.org/w/api.php"
PROBE_TIMEOUT_SECONDS = 15.0
PROBE_MAX_BYTES = 64 * 1024
PROBE_QUERY = {
    "action": "query",
    "meta": "siteinfo",
    "format": "json",
    "formatversion": "2",
    "maxlag": "-1",
}

class LagProbeError(RuntimeError):
    """The lag could not be read; the message says why."""

@dataclass(frozen=True)
class LagReading:
    """What one refused request reported."""

    lag: float
    host: str | None = None
    kind: str | None = None
    queryservice_lag: float | None = None

    def lines(self, measured_at: datetime) -> list[str]:
        """``key=value`` lines for logs and job summaries, in a fixed order."""
        values = {
            "measured_at": measured_at.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "lag_seconds": f"{self.lag:g}",
            "host": self.host or "",
            "type": self.kind or "",
            "queryservice_lag_seconds": "" if self.queryservice_lag is None else f"{self.queryservice_lag:g}",
        }
        return [f"{key}={value}" for key, value in values.items()]

def read_lag(
    *,
    api_url: str = WIKIDATA_API_URL,
    user_agent: str = DEFAULT_USER_AGENT,
    timeout: float = PROBE_TIMEOUT_SECONDS,
    opener: Callable[..., Any] | None = None,
) -> LagReading:
    """Make one ``maxlag=-1`` request and return the lag it reports."""
    url = f"{api_url}?{urlencode(PROBE_QUERY)}"
    try:
        with open_url(
            url,
            timeout=timeout,
            user_agent=user_agent,
            headers={"Accept": "application/json"},
            opener=opener,
            max_bytes=PROBE_MAX_BYTES,
        ) as response:
            payload = json.load(response)
    except (
        URLError,
        TimeoutError,
        ConnectionError,
        HTTPException,
        ssl.SSLError,
        ResponseRefusedError,
        ValueError,
    ) as error:
        if isinstance(error, HTTPError):
            error.close()
        raise LagProbeError(f"lag request to {api_url} failed: {error}") from error
    return _reading(payload, api_url)

def _reading(payload: Any, api_url: str) -> LagReading:
    error = payload.get("error") if isinstance(payload, dict) else None
    if not isinstance(error, dict) or error.get("code") != "maxlag":
        raise LagProbeError(f"{api_url} did not answer maxlag=-1 with a maxlag error")
    lag = _seconds(error.get("lag"))
    if lag is None:
        raise LagProbeError(f"{api_url} answered maxlag without a numeric lag")
    host = error.get("host")
    kind = error.get("type")
    return LagReading(
        lag=lag,
        host=host if isinstance(host, str) else None,
        kind=kind if isinstance(kind, str) else None,
        queryservice_lag=_seconds(error.get("queryserviceLag")),
    )

def _seconds(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    seconds = float(value)
    return seconds if math.isfinite(seconds) and seconds >= 0 else None

def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Print the lag Wikidata reports now, from one request.")
    parser.add_argument("--user-agent", default=DEFAULT_USER_AGENT, help="User-Agent with a contact")
    args = parser.parse_args(argv)
    measured_at = datetime.now(timezone.utc)
    try:
        reading = read_lag(user_agent=args.user_agent)
    except LagProbeError as error:
        print(f"error={' '.join(str(error).split())}", file=sys.stderr)
        return 1
    print("\n".join(reading.lines(measured_at)))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
