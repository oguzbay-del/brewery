#!/usr/bin/env python3
"""Tests for branch_sync_check.py. Run: python3 -I .github/scripts/test_branch_sync_check.py"""
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
SCRIPT = os.path.join(HERE, "branch_sync_check.py")
sys.path.insert(0, HERE)

import branch_sync_check as check  # noqa: E402

M = "sunucu/migrations/"


class ClassifyTest(unittest.TestCase):
    def test_clean_behind_main_keeps_both_changes(self):
        result = check.classify(
            ["web/src/a.ts", M + "0260_pr.sql"],
            ["sunucu/crates/api/src/lib.rs", M + "0261_main.sql"],
            [M + "0259_old.sql", M + "0260_pr.sql", M + "0261_main.sql"],
        )
        self.assertEqual(result, {"status": "clean", "files": [], "numbers": []})

    def test_real_overlap_stops_and_names_files(self):
        result = check.classify(
            ["web/src/a.ts", "docs/x.md", "web/src/b.ts"],
            ["web/src/b.ts", "docs/x.md", "other.txt"],
            [],
        )
        self.assertEqual(result["status"], "overlap")
        self.assertEqual(result["files"], ["docs/x.md", "web/src/b.ts"])

    def test_duplicate_migration_number_stops(self):
        result = check.classify(
            [M + "0260_pr.sql"],
            [M + "0260_main.sql"],
            [M + "0259_old.sql", M + "0260_pr.sql", M + "0260_main.sql"],
        )
        self.assertEqual(result["status"], "migration_conflict")
        self.assertEqual(result["numbers"], [260])

    def test_new_migration_clashing_with_old_number_stops(self):
        result = check.classify(
            [M + "0259_new.sql"], [], [M + "0259_old.sql", M + "0259_new.sql"]
        )
        self.assertEqual(result["status"], "migration_conflict")

    def test_old_duplicate_not_touched_is_ignored(self):
        result = check.classify(
            ["web/src/a.ts"], [], [M + "0100_a.sql", M + "0100_b.sql"]
        )
        self.assertEqual(result["status"], "clean")

    def test_empty_inputs_are_clean(self):
        self.assertEqual(check.classify([], [], [])["status"], "clean")

    def test_same_migration_file_on_both_sides_is_overlap(self):
        result = check.classify(
            [M + "0260_x.sql"], [M + "0260_x.sql"], [M + "0260_x.sql"]
        )
        self.assertEqual(result["status"], "overlap")
        self.assertEqual(result["files"], [M + "0260_x.sql"])

    def test_dot_slash_prefix_is_normalized(self):
        result = check.classify(["./a.txt"], ["a.txt"], [])
        self.assertEqual(result["status"], "overlap")

    def test_malformed_inputs_fail_closed(self):
        bad = [None, "a.txt", 5, [1], [None], [""], ["/abs"], ["../x"], ["a/../../x"], ["a\x00b"]]
        for value in bad:
            with self.subTest(value=value):
                with self.assertRaises(check.InputError):
                    check.classify(value, [], [])
                with self.assertRaises(check.InputError):
                    check.classify([], value, [])
                with self.assertRaises(check.InputError):
                    check.classify([], [], value)


class CommandLineTest(unittest.TestCase):
    def run_cli(self, pr, main, migrations):
        with tempfile.TemporaryDirectory() as root:
            args = [sys.executable, "-I", SCRIPT]
            for flag, value in (
                ("--pr-paths", pr),
                ("--main-paths", main),
                ("--migration-files", migrations),
            ):
                path = os.path.join(root, flag.strip("-"))
                if value is not None:
                    with open(path, "w", encoding="utf-8") as handle:
                        handle.write(value)
                args += [flag, path]
            done = subprocess.run(args, capture_output=True, text=True)
            return done.returncode, done.stdout + done.stderr

    def test_clean_exit_zero(self):
        code, output = self.run_cli("a\n", "b\n", "")
        self.assertEqual(code, 0, output)

    def test_overlap_exit_one_names_file(self):
        code, output = self.run_cli("a\nweb/x.ts\n", "web/x.ts\n", "")
        self.assertEqual(code, 1, output)
        self.assertIn("web/x.ts", output)

    def test_unreadable_input_exit_two(self):
        code, output = self.run_cli("a\n", None, "")
        self.assertEqual(code, 2, output)
        self.assertIn("input error", output)

    def test_invalid_path_exit_two(self):
        code, output = self.run_cli("/etc/passwd\n", "", "")
        self.assertEqual(code, 2, output)


if __name__ == "__main__":
    unittest.main(verbosity=2)
