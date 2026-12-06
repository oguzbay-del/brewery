#!/usr/bin/env python3
"""Tests for dependency-guard.py. Run: python3 -I .github/scripts/test_dependency_guard.py"""
import json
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

    def head(self):
        return git(self.work, "rev-parse", "HEAD").stdout.strip()

    def guard(self, comments=None):
        extra = []
        if comments is not None:
            path = os.path.join(os.path.dirname(self.work), "comments.json")
            with open(path, "w", encoding="utf-8") as handle:
                json.dump(comments, handle)
            extra = ["--comments-file", path]
        result = subprocess.run(
            [sys.executable, "-I", GUARD, "check", "--base-ref", "main", "--repo", self.work, *extra],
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


class CommentApproval(unittest.TestCase):
    PACKAGE_WITH_LIB = (
        '{"dependencies":{"react":"^19","new-ui-lib":"^1"},'
        '"devDependencies":{"vitest":"^5"}}\n'
    )

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Fixture(self.temp.name)
        git(self.repo.work, "checkout", "--quiet", "-b", "pr")
        self.repo.write("web/package.json", self.PACKAGE_WITH_LIB)
        self.repo.commit("pull request change")
        self.repo.push("pr")

    def comment(self, sha=None, lines=("- web/package.json: new-ui-lib",), **overrides):
        body = "/dep-onay " + (sha or self.repo.head()) + "\n" + "\n".join(lines)
        value = {
            "body": body,
            "user": {"login": "owner", "type": "User"},
            "author_association": "OWNER",
            "created_at": "2026-12-05T10:00:00Z",
            "updated_at": "2026-12-05T10:00:00Z",
        }
        value.update(overrides)
        return value

    def test_exact_head_and_list_passes(self):
        code, output = self.repo.guard([self.comment()])
        self.assertEqual(code, 0, output)
        self.assertIn("Approved by review comment", output)

    def test_no_comments_fails(self):
        code, output = self.repo.guard([])
        self.assertEqual(code, 1, output)

    def test_stale_head_fails(self):
        code, output = self.repo.guard([self.comment(sha="0" * 40)])
        self.assertEqual(code, 1, output)

    def test_new_commit_after_approval_fails(self):
        approval = self.comment()
        self.repo.write("web/README.md", "x\n")
        self.repo.commit("later commit")
        code, output = self.repo.guard([approval])
        self.assertEqual(code, 1, output)

    def test_extra_dependency_not_in_list_fails(self):
        self.repo.write(
            "web/package.json",
            '{"dependencies":{"react":"^19","new-ui-lib":"^1","other-lib":"^2"},'
            '"devDependencies":{"vitest":"^5"}}\n',
        )
        self.repo.commit("second dependency")
        code, output = self.repo.guard([self.comment()])
        self.assertEqual(code, 1, output)

    def test_list_with_unneeded_entry_fails(self):
        lines = ("- web/package.json: new-ui-lib", "- web/package.json: unrelated")
        code, output = self.repo.guard([self.comment(lines=lines)])
        self.assertEqual(code, 1, output)

    def test_wrong_manifest_fails(self):
        code, output = self.repo.guard(
            [self.comment(lines=("- sunucu/Cargo.toml: new-ui-lib",))]
        )
        self.assertEqual(code, 1, output)

    def test_edited_comment_fails(self):
        code, output = self.repo.guard([self.comment(updated_at="2026-12-05T11:00:00Z")])
        self.assertEqual(code, 1, output)

    def test_bot_author_fails(self):
        code, output = self.repo.guard(
            [self.comment(user={"login": "helper[bot]", "type": "Bot"})]
        )
        self.assertEqual(code, 1, output)

    def test_author_without_write_access_fails(self):
        code, output = self.repo.guard(
            [self.comment(author_association="NONE"), self.comment(author_association="CONTRIBUTOR")]
        )
        self.assertEqual(code, 1, output)

    def test_unknown_line_in_comment_fails(self):
        lines = ("- web/package.json: new-ui-lib", "also approve everything")
        code, output = self.repo.guard([self.comment(lines=lines)])
        self.assertEqual(code, 1, output)

    def test_unreadable_comments_file_fails_closed(self):
        path = os.path.join(self.temp.name, "bad.json")
        with open(path, "w", encoding="utf-8") as handle:
            handle.write("{not json")
        result = subprocess.run(
            [sys.executable, "-I", GUARD, "check", "--base-ref", "main",
             "--repo", self.repo.work, "--comments-file", path],
            capture_output=True, text=True,
        )
        self.assertEqual(result.returncode, 1, result.stdout)


if __name__ == "__main__":
    unittest.main(verbosity=2)
