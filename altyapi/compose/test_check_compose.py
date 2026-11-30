"""Unit tests for check_compose.py.

Run: python3 -I altyapi/compose/test_check_compose.py
"""

from __future__ import annotations

import contextlib
import io
import os
import sys
import tempfile
import unittest
from pathlib import Path

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import check_compose


GOOD = """\
name: test
services:
  app:
    image: example/app:1.2.3
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8080"
    healthcheck:
      test: ["CMD", "/app", "health"]
  migrate:
    image: demleme/migrate:dev
    restart: "no"
"""


def lint(text):
    return check_compose.lint_text(text)


class CheckComposeTest(unittest.TestCase):
    def test_good_file_has_no_problem(self):
        self.assertEqual(lint(GOOD), [])

    def test_current_compose_file_has_no_problem(self):
        self.assertTrue(check_compose.DEFAULT_FILE.is_file())
        self.assertEqual(check_compose.lint_file(check_compose.DEFAULT_FILE), [])

    def test_default_file_exits_zero(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(check_compose.main([]), 0)

    def test_latest_tag_fails(self):
        text = GOOD.replace("example/app:1.2.3", "example/app:latest")
        problems = lint(text)
        self.assertTrue(any("latest" in problem for problem in problems), problems)

    def test_missing_tag_fails(self):
        text = GOOD.replace("example/app:1.2.3", "example/app")
        problems = lint(text)
        self.assertTrue(any("no tag" in problem for problem in problems), problems)

    def test_digest_is_pinned(self):
        digest = "example/app@sha256:" + "0" * 64
        text = GOOD.replace("example/app:1.2.3", digest)
        self.assertEqual(lint(text), [])

    def test_local_dev_image_is_allowed(self):
        text = GOOD.replace("example/app:1.2.3", "demleme/api:dev")
        self.assertEqual(lint(text), [])

    def test_port_without_host_ip_fails(self):
        text = GOOD.replace('- "127.0.0.1:8080:8080"', '- "8080:8080"')
        problems = lint(text)
        self.assertTrue(any("127.0.0.1" in problem for problem in problems), problems)

    def test_port_on_all_interfaces_fails(self):
        text = GOOD.replace('- "127.0.0.1:8080:8080"', '- "0.0.0.0:8080:8080"')
        problems = lint(text)
        self.assertTrue(any("127.0.0.1" in problem for problem in problems), problems)

    def test_unquoted_port_item_is_read(self):
        text = GOOD.replace('- "127.0.0.1:8080:8080"', "- 127.0.0.1:8080:8080")
        self.assertEqual(lint(text), [])

    def test_flow_sequence_ports_are_read(self):
        text = GOOD.replace(
            '    ports:\n      - "127.0.0.1:8080:8080"\n',
            '    ports: ["127.0.0.1:8080:8080"]\n',
        )
        self.assertEqual(lint(text), [])

    def test_flow_sequence_port_without_host_ip_fails(self):
        text = GOOD.replace(
            '    ports:\n      - "127.0.0.1:8080:8080"\n',
            '    ports: ["8080:8080"]\n',
        )
        self.assertTrue(lint(text))

    def test_long_port_syntax_with_loopback_passes(self):
        text = GOOD.replace(
            '    ports:\n      - "127.0.0.1:8080:8080"\n',
            "    ports:\n"
            "      - target: 8080\n"
            "        published: 8080\n"
            "        host_ip: 127.0.0.1\n",
        )
        self.assertEqual(lint(text), [])

    def test_long_port_syntax_with_all_interfaces_fails(self):
        text = GOOD.replace(
            '    ports:\n      - "127.0.0.1:8080:8080"\n',
            "    ports:\n"
            "      - target: 8080\n"
            "        published: 8080\n"
            "        host_ip: 0.0.0.0\n",
        )
        problems = lint(text)
        self.assertTrue(any("127.0.0.1" in problem for problem in problems), problems)

    def test_missing_healthcheck_fails(self):
        text = GOOD.replace(
            '    healthcheck:\n      test: ["CMD", "/app", "health"]\n', ""
        )
        problems = lint(text)
        self.assertTrue(
            any("no healthcheck" in problem for problem in problems), problems
        )

    def test_migrate_is_exempt(self):
        text = """\
name: test
services:
  migrate:
    image: demleme/migrate:dev
    restart: "no"
"""
        self.assertEqual(lint(text), [])

    def test_one_shot_restart_is_exempt(self):
        text = """\
name: test
services:
  seed:
    image: demleme/migrate:dev
    restart: "no"
"""
        self.assertEqual(lint(text), [])

    def test_missing_services_block_fails(self):
        problems = lint("name: test\n")
        self.assertTrue(any("services" in problem for problem in problems), problems)

    def test_empty_services_block_fails(self):
        problems = lint("name: test\nservices:\n")
        self.assertTrue(problems)

    def test_bad_file_exits_one(self):
        text = GOOD.replace("example/app:1.2.3", "example/app:latest")
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "compose.yaml"
            path.write_text(text, encoding="utf-8")
            output = io.StringIO()
            with contextlib.redirect_stdout(output):
                code = check_compose.main([str(path)])
        self.assertEqual(code, 1)
        self.assertIn("latest", output.getvalue())

    def test_missing_file_exits_one(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "missing.yaml"
            with contextlib.redirect_stdout(io.StringIO()):
                code = check_compose.main([str(path)])
        self.assertEqual(code, 1)


if __name__ == "__main__":
    unittest.main()
