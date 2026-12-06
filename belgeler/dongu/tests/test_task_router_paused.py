"""Test for a paused quota with an empty task list (#1148). Run with unittest."""

import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location(
    "task_router", Path(__file__).parents[1] / "task_router.py")
router = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(router)


def paused_quota():
    return {"paused": True, "owner_slots": {}}


class PausedEmptyQueueTests(unittest.TestCase):
    def test_route_empty_paused(self):
        self.assertEqual(router.route([], paused_quota()), [])

    def test_route_pages_empty_paused(self):
        self.assertEqual(router.route_pages([[]], paused_quota()), [])


if __name__ == "__main__":
    unittest.main()
