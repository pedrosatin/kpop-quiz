
from __future__ import annotations

import io
import json
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import datetime, timezone
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlsplit

from kpop_scraping import wikidata_lag
from kpop_scraping.http_request import DEFAULT_USER_AGENT
from kpop_scraping.wikidata_lag import LagProbeError, LagReading, main, read_lag

MAXLAG_ANSWER = {
    "error": {
        "code": "maxlag",
        "info": "Waiting for wdqs1016: 4.6 seconds lagged.",
        "host": "wdqs1016",
        "lag": 4.6,
        "type": "wikibase-queryservice",
        "queryserviceLag": 276,
    },
    "servedby": "mw-api-ext.codfw.main",
}


class Response(io.BytesIO):
    def __init__(self, payload: object):
        body = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
        super().__init__(body)
        self.length = len(body)


class FakeOpener:
    def __init__(self, answer: object):
        self.answer = answer
        self.requests = []

    def __call__(self, request, *, timeout):
        self.requests.append((request, timeout))
        if isinstance(self.answer, Exception):
            raise self.answer
        return Response(self.answer)


class ReadLagTests(unittest.TestCase):
    def test_one_request_with_maxlag_minus_one_user_agent_and_timeout(self):
        opener = FakeOpener(MAXLAG_ANSWER)
        reading = read_lag(opener=opener)
        self.assertEqual(
            reading,
            LagReading(lag=4.6, host="wdqs1016", kind="wikibase-queryservice", queryservice_lag=276.0),
        )
        self.assertEqual(len(opener.requests), 1)
        request, timeout = opener.requests[0]
        self.assertEqual(timeout, wikidata_lag.PROBE_TIMEOUT_SECONDS)
        self.assertEqual(request.get_header("User-agent"), DEFAULT_USER_AGENT)
        url = urlsplit(request.full_url)
        self.assertEqual(f"{url.scheme}://{url.netloc}{url.path}", "https://www.wikidata.org/w/api.php")
        self.assertEqual(
            {key: values[0] for key, values in parse_qs(url.query).items()},
            {"action": "query", "meta": "siteinfo", "format": "json", "formatversion": "2", "maxlag": "-1"},
        )

    def test_failures_raise_lag_probe_error(self):
        url = "https://www.wikidata.org/w/api.php"
        for name, answer in (
            ("network", URLError("Name or service not known")),
            ("timeout", TimeoutError("timed out")),
            ("http status", HTTPError(url, 503, "Service Unavailable", {}, io.BytesIO())),
            ("not json", b"<html>maintenance</html>"),
            ("not a maxlag error", {"batchcomplete": True, "query": {"general": {}}}),
            ("another error", {"error": {"code": "ratelimited", "info": "slow down"}}),
            ("no lag", {"error": {"code": "maxlag", "info": "Waiting"}}),
            ("lag not a number", {"error": {"code": "maxlag", "lag": "4.6"}}),
            ("lag is a boolean", {"error": {"code": "maxlag", "lag": True}}),
            ("not an object", [1, 2]),
        ):
            with self.subTest(name), self.assertRaises(LagProbeError):
                read_lag(opener=FakeOpener(answer))

    def test_optional_fields_may_be_missing(self):
        reading = read_lag(opener=FakeOpener({"error": {"code": "maxlag", "lag": 0}}))
        self.assertEqual(reading, LagReading(lag=0.0))

    def test_reading_lines_are_stable_key_value_pairs(self):
        reading = LagReading(lag=4.6, host="wdqs1016", kind="wikibase-queryservice", queryservice_lag=276.0)
        self.assertEqual(reading.lines(datetime(2026, 11, 29, 21, 7, 34, tzinfo=timezone.utc)), [
            "measured_at=2026-11-29T21:07:34Z",
            "lag_seconds=4.6",
            "host=wdqs1016",
            "type=wikibase-queryservice",
            "queryservice_lag_seconds=276",
        ])


class CommandTests(unittest.TestCase):
    def test_prints_the_reading(self):
        reading = LagReading(lag=12.25, host="wdqs1020", kind="wikibase-queryservice", queryservice_lag=735.0)
        stdout = io.StringIO()
        with patch.object(wikidata_lag, "read_lag", return_value=reading), redirect_stdout(stdout):
            self.assertEqual(main([]), 0)
        lines = stdout.getvalue().splitlines()
        self.assertRegex(lines[0], r"^measured_at=\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")
        self.assertEqual(lines[1:], [
            "lag_seconds=12.25", "host=wdqs1020", "type=wikibase-queryservice", "queryservice_lag_seconds=735",
        ])

    def test_failed_reading_exits_1_with_the_reason(self):
        stderr = io.StringIO()
        with (
            patch.object(wikidata_lag, "read_lag", side_effect=LagProbeError("lag request failed:\ntimed out")),
            redirect_stderr(stderr),
        ):
            self.assertEqual(main([]), 1)
        self.assertEqual(stderr.getvalue(), "error=lag request failed: timed out\n")


if __name__ == "__main__":
    unittest.main()
