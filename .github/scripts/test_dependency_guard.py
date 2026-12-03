#!/usr/bin/env python3
"""Tests for dependency-guard.py. Run: python3 -I .github/scripts/test_dependency_guard.py"""
import os
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
GUARD = os.path.join(HERE, "dependency-guard.py")

PACKAGE = '{"dependencies":{"react":"^19"},"devDependencies":{"vitest":"^5"}}\n'
CARGO = """[workspace]
members = ["crates/app"]

[workspace.dependencies]
axum = "0.8"
"""


def git(cwd, *args):
    return subprocess.run(
        ["git", *args], cwd=cwd, check=True, capture_output=True, text=True
    )


class Fixture:
    """A work clone and a bare origin. main is the base branch."""

    def __init__(self, root):
        self.origin = os.path.join(root, "origin.git")
        self.work = os.path.join(root, "work")
        git(root, "init", "--bare", "--quiet", self.origin)
        git(root, "init", "--quiet", "--initial-branch=main", self.work)
        git(self.work, "config", "user.email", "test@example.test")
        git(self.work, "config", "user.name", "test")
        git(self.work, "remote", "add", "origin", self.origin)
        self.write("web/package.json", PACKAGE)
        self.write("sunucu/Cargo.toml", CARGO)
        self.write("sunucu/crates/app/Cargo.toml", '[package]\nname = "app"\nversion = "0.1.0"\n')
        self.commit("initial")
        self.push()

    def path(self, relative):
        return os.path.join(self.work, relative)

    def write(self, relative, text):
        full = self.path(relative)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as handle:
            handle.write(text)

    def commit(self, message):
        git(self.work, "add", "-A")
        git(self.work, "commit", "--quiet", "-m", message)

    def push(self, *refs):
        git(self.work, "push", "--quiet", "origin", *(refs or ("main",)))

    def advance_main(self, relative, text, message="main change"):
        git(self.work, "checkout", "--quiet", "main")
        self.write(relative, text)
        self.commit(message)
        self.push()

    def guard(self):
        result = subprocess.run(
            [sys.executable, "-I", GUARD, "check", "--base-ref", "main", "--repo", self.work],
            capture_output=True,
            text=True,
        )
        return result.returncode, result.stdout + result.stderr


class DependencyGuard(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Fixture(self.temp.name)

    def start_branch(self, relative, text):
        git(self.repo.work, "checkout", "--quiet", "-b", "pr")
        self.repo.write(relative, text)
        self.repo.commit("pull request change")
        self.repo.push("pr")

    def test_crate_added_on_main_after_branch_point_passes(self):
        self.start_branch("web/src/telemetry/track.test.ts", "export const a = 1;\n")
        self.repo.advance_main(
            "sunucu/crates/web-static/Cargo.toml",
            '[package]\nname = "web-static"\nversion = "0.1.0"\n\n'
            '[dependencies]\naxum.workspace = true\ntokio = "1"\n',
            "add web-static crate",
        )
        git(self.repo.work, "fetch", "--quiet", "origin")
        git(self.repo.work, "merge", "--quiet", "--no-edit", "origin/main")

        code, output = self.repo.guard()

        self.assertEqual(code, 0, output)

    def test_stale_branch_behind_main_passes(self):
        self.start_branch("web/src/telemetry/track.test.ts", "export const a = 1;\n")
        self.repo.advance_main(
            "web/static/README.md", "later main change\n", "later main change"
        )

        code, output = self.repo.guard()

        self.assertEqual(code, 0, output)

    def test_new_package_dependency_fails(self):
        self.start_branch(
            "web/package.json",
            '{"dependencies":{"react":"^19","new-ui-lib":"^1"},'
            '"devDependencies":{"vitest":"^5"}}\n',
        )

        code, output = self.repo.guard()

        self.assertEqual(code, 1, output)
        self.assertIn("new-ui-lib", output)

    def test_new_cargo_manifest_fails(self):
        self.start_branch(
            "sunucu/crates/brand-new/Cargo.toml",
            '[package]\nname = "brand-new"\nversion = "0.1.0"\n\n'
            '[dependencies]\nanyhow = "1"\n',
        )

        code, output = self.repo.guard()

        self.assertEqual(code, 1, output)
        self.assertIn("anyhow", output)

    def test_version_bump_passes(self):
        self.start_branch(
            "web/package.json",
            '{"dependencies":{"react":"^20"},"devDependencies":{"vitest":"^6"}}\n',
        )

        code, output = self.repo.guard()

        self.assertEqual(code, 0, output)


class AllowList(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Fixture(self.temp.name)

    def start_branch(self, relative, text):
        git(self.repo.work, "checkout", "--quiet", "-b", "pr")
        self.repo.write(relative, text)
        self.repo.commit("pull request change")
        self.repo.push("pr")

    ALLOW = (
        '{"allowed":[{"manifest":"web/package.json","name":"new-ui-lib",'
        '"spec":"1.0.0"}]}\n'
    )
    PACKAGE_WITH_LIB = (
        '{"dependencies":{"react":"^19","new-ui-lib":"%s"},'
        '"devDependencies":{"vitest":"^5"}}\n'
    )

    def test_allowlisted_dependency_with_exact_spec_passes(self):
        self.repo.advance_main(".github/dependency-allowlist.json", self.ALLOW)
        self.start_branch("web/package.json", self.PACKAGE_WITH_LIB % "1.0.0")

        code, output = self.repo.guard()

        self.assertEqual(code, 0, output)
        self.assertIn("allow-list", output)

    def test_allowlisted_name_with_other_spec_fails(self):
        self.repo.advance_main(".github/dependency-allowlist.json", self.ALLOW)
        self.start_branch("web/package.json", self.PACKAGE_WITH_LIB % "^1")

        code, output = self.repo.guard()

        self.assertEqual(code, 1, output)
        self.assertIn("new-ui-lib", output)

    def test_allowlist_edited_in_pull_request_is_ignored(self):
        self.start_branch("web/package.json", self.PACKAGE_WITH_LIB % "1.0.0")
        self.repo.write(".github/dependency-allowlist.json", self.ALLOW)
        self.repo.commit("self-approve")
        self.repo.push("pr")

        code, output = self.repo.guard()

        self.assertEqual(code, 1, output)
        self.assertIn("new-ui-lib", output)


if __name__ == "__main__":
    unittest.main(verbosity=2)
