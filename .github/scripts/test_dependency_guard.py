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

    def guard(self, *args):
        result = subprocess.run(
            [sys.executable, "-I", GUARD, "check", "--base-ref", "main", "--repo", self.work, *args],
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




    def test_reviewed_exact_head_passes_without_checkout(self):
        self.start_branch(
            "web/package.json",
            '{"dependencies":{"react":"^19","new-ui-lib":"1.2.3"}}',
        )
        head = git(self.repo.work, "rev-parse", "HEAD").stdout.strip()
        git(self.repo.work, "checkout", "--quiet", "main")
        code, output = self.repo.guard("--head-sha", head)
        self.assertEqual(code, 1, output)
        code, output = self.repo.guard("--head-sha", head, "--approved-head", head)
        self.assertEqual(code, 0, output)
        code, output = self.repo.guard("--head-sha", head, "--approved-head", "b" * 40)
        self.assertEqual(code, 1, output)

    def test_approval_does_not_accept_invalid_manifest(self):
        self.start_branch("web/package.json", "{invalid JSON")
        head = git(self.repo.work, "rev-parse", "HEAD").stdout.strip()
        code, output = self.repo.guard("--approved-head", head)
        self.assertEqual(code, 1, output)


class OwnerReview(unittest.TestCase):
    def setUp(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location(
            "owner_review", os.path.join(HERE, "owner-review.py")
        )
        self.module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.module)
        self.head = "a" * 40
        self.pr = {
            "number": 728, "state": "open",
            "base": {"ref": "main", "repo": {
                "id": 123, "full_name": "owner/repo",
                "owner": {"id": 1, "type": "User"},
            }},
            "head": {"sha": self.head},
            "user": {"id": 2},
        }
        self.review = {
            "user": {"id": 1, "type": "User"},
            "state": "APPROVED", "author_association": "OWNER",
            "commit_id": self.head, "body": f"/c-review {self.head}",
        }

    def approved(self, reviews):
        return self.module.approved(
            self.pr, reviews, "owner/repo", 728, self.head, "main", 123
        )

    def test_exact_independent_owner_review(self):
        self.assertTrue(self.approved([self.review]))

    def test_no_review(self):
        self.assertFalse(self.approved([]))

    def test_self_review(self):
        self.pr["user"]["id"] = 1
        self.assertFalse(self.approved([self.review]))

    def test_wrong_account_or_bot(self):
        for user in ({"id": 2, "type": "User"}, {"id": 1, "type": "Bot"}):
            self.assertFalse(self.approved([{**self.review, "user": user}]))

    def test_wrong_association(self):
        self.assertFalse(self.approved([{**self.review, "author_association": "MEMBER"}]))

    def test_stale_commit(self):
        self.assertFalse(self.approved([{**self.review, "commit_id": "b" * 40}]))

    def test_wrong_body(self):
        self.assertFalse(self.approved([{**self.review, "body": "approved"}]))

    def test_dismissed_or_changes_requested(self):
        for state in ("DISMISSED", "CHANGES_REQUESTED"):
            self.assertFalse(self.approved([self.review, {**self.review, "state": state}]))

    def test_changed_head_or_closed_pr(self):
        self.pr["head"]["sha"] = "b" * 40
        self.assertFalse(self.approved([self.review]))
        self.pr["head"]["sha"] = self.head
        self.pr["state"] = "closed"
        self.assertFalse(self.approved([self.review]))

    def test_wrong_repository(self):
        self.pr["base"]["repo"]["id"] = 999
        self.assertFalse(self.approved([self.review]))


if __name__ == "__main__":
    unittest.main(verbosity=2)
