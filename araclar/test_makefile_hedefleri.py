"""Check the root Makefile: .PHONY names, help comments and rule names.

Run with: python3 -I araclar/test_makefile_hedefleri.py
The isolated flag removes the script directory from sys.path, so the
repository root is found with Path(__file__).resolve().parents[1].
"""

import re
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
MAKEFILE_PATH = REPO_ROOT / "Makefile"

PHONY_LINE = re.compile(r"^\.PHONY:\s*(.*)$")
RULE_LINE = re.compile(r"^([a-z0-9-]+):")
COMMENT_SEPARATOR = "## "


def read_makefile_lines(path=MAKEFILE_PATH):
    """Return the Makefile lines as a list of strings."""
    return path.read_text(encoding="utf-8").splitlines()


def collect_phony_names(lines):
    """Collect every name on every line that starts with ``.PHONY:``."""
    names = []
    for line in lines:
        match = PHONY_LINE.match(line)
        if match:
            names.extend(match.group(1).split())
    return names


def collect_rule_entries(lines):
    """Collect ``(name, comment)`` for every top-level rule line.

    ``comment`` is the text after ``## `` with the surrounding spaces
    removed, or ``None`` when the rule line has no ``## `` separator.
    """
    entries = []
    for line in lines:
        match = RULE_LINE.match(line)
        if not match:
            continue
        if COMMENT_SEPARATOR in line:
            comment = line.split(COMMENT_SEPARATOR, 1)[1].strip()
        else:
            comment = None
        entries.append((match.group(1), comment))
    return entries


class MakefileTargetsTest(unittest.TestCase):
    def setUp(self):
        self.lines = read_makefile_lines()
        self.phony_names = collect_phony_names(self.lines)
        self.rules = collect_rule_entries(self.lines)
        self.rule_names = [name for name, _ in self.rules]

    def test_each_phony_name_has_rule(self):
        rule_names = set(self.rule_names)
        missing = [name for name in self.phony_names if name not in rule_names]
        self.assertEqual(
            [],
            missing,
            ".PHONY names without a rule: {0}".format(missing),
        )

    def test_each_commented_rule_is_phony(self):
        phony_names = set(self.phony_names)
        missing = [
            name
            for name, comment in self.rules
            if comment is not None and name not in phony_names
        ]
        self.assertEqual(
            [],
            missing,
            "rules with a help comment not in .PHONY: {0}".format(missing),
        )

    def test_help_target_exists(self):
        self.assertIn("help", self.rule_names)

    def test_no_empty_help_comment(self):
        empty = [name for name, comment in self.rules if comment == ""]
        self.assertEqual(
            [],
            empty,
            "rules with an empty help comment: {0}".format(empty),
        )

    def test_no_duplicate_rule_name(self):
        seen = set()
        duplicates = []
        for name in self.rule_names:
            if name in seen:
                duplicates.append(name)
            seen.add(name)
        self.assertEqual(
            [],
            duplicates,
            "rule names that appear more than once: {0}".format(duplicates),
        )


if __name__ == "__main__":
    unittest.main()
