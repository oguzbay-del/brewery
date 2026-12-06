"""Test the task router on an empty task list (#1143). Run with unittest."""

import importlib.util
from pathlib import Path
import unittest

SPEC = importlib.util.spec_from_file_location(
    "task_router", Path(__file__).parents[1] / "task_router.py")
router = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(router)

QUOTA = {"paused": False, "owner_slots": {"deepseek": 2}}


class EmptyTaskListTests(unittest.TestCase):
    def test_route_empty_list(self):
        self.assertEqual(router.route([], QUOTA), [])

    def test_route_pages_empty_page(self):
        self.assertEqual(router.route_pages([[]], QUOTA), [])


if __name__ == "__main__":
    unittest.main()
