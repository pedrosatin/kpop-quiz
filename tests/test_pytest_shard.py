from __future__ import annotations

import unittest
from pathlib import Path

from tests.pytest_shard import SHARD_ENV, shard_items

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"


class ShardItemsTest(unittest.TestCase):
    def test_the_shards_run_every_test_exactly_once(self):
        items = list(range(11))
        parts = [shard_items(items, f"{index}/3") for index in (1, 2, 3)]
        self.assertEqual(sorted(item for part in parts for item in part), items)

    def test_a_shard_outside_the_total_is_rejected(self):
        for shard in ("0/2", "3/2", "2"):
            with self.subTest(shard=shard), self.assertRaises(ValueError):
                shard_items([], shard)

    def test_workflows_start_every_shard_they_split_into(self):
        for workflow in ("ci.yml", "pages.yml"):
            text = (WORKFLOWS / workflow).read_text(encoding="utf-8")
            with self.subTest(workflow=workflow):
                self.assertIn("shard: [1, 2]", text)
                self.assertIn(f"{SHARD_ENV}: ${{{{ matrix.shard }}}}/2", text)
