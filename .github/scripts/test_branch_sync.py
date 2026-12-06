#!/usr/bin/env python3
"""Tests for branch_sync.py using temporary local git repositories (no network)."""

import os
import shutil
import subprocess
import sys
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import branch_sync  # noqa: E402


def run(args, cwd):
    env = dict(os.environ, GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.invalid",
               GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@example.invalid")
    return subprocess.run(args, cwd=cwd, env=env, capture_output=True, text=True, check=True).stdout.strip()


def commit(cwd, path, text, message):
    full = os.path.join(cwd, path)
    os.makedirs(os.path.dirname(full) or cwd, exist_ok=True)
    with open(full, "w", encoding="utf-8") as handle:
        handle.write(text)
    run(["git", "add", path], cwd)
    run(["git", "commit", "-q", "-m", message], cwd)


class BranchSyncTest(unittest.TestCase):
    def setUp(self):
        self.root = tempfile.mkdtemp(prefix="branch-sync-test-")
        self.remote = os.path.join(self.root, "origin.git")
        self.seed = os.path.join(self.root, "seed")
        self.work = os.path.join(self.root, "work")
        run(["git", "init", "-q", "--bare", "-b", "main", self.remote], self.root)
        run(["git", "init", "-q", "-b", "main", self.seed], self.root)
        commit(self.seed, "shared.txt", "base\n", "base")
        run(["git", "remote", "add", "origin", self.remote], self.seed)
        run(["git", "push", "-q", "origin", "main"], self.seed)
        run(["git", "checkout", "-q", "-b", "feature"], self.seed)
        commit(self.seed, "feature.txt", "feature\n", "feature work")
        run(["git", "push", "-q", "origin", "feature"], self.seed)
        run(["git", "checkout", "-q", "main"], self.seed)
        run(["git", "clone", "-q", self.remote, self.work], self.root)

    def tearDown(self):
        shutil.rmtree(self.root, ignore_errors=True)

    def push_main(self, path, text, message):
        run(["git", "checkout", "-q", "main"], self.seed)
        commit(self.seed, path, text, message)
        run(["git", "push", "-q", "origin", "main"], self.seed)

    def remote_head(self, branch):
        return run(["git", "rev-parse", "refs/heads/" + branch], self.remote)

    def test_clean_behind_main_merges_and_pushes(self):
        self.push_main("main_only.txt", "main\n", "main change")
        head = self.remote_head("feature")
        result = branch_sync.sync(self.work, "feature", head, "origin/main", "origin", False)
        self.assertEqual(result["status"], "synced")
        self.assertTrue(result["pushed"])
        new_head = self.remote_head("feature")
        self.assertNotEqual(new_head, head)
        run(["git", "fetch", "-q", "origin", "feature"], self.work)
        files = run(["git", "ls-tree", "--name-only", "-r", "FETCH_HEAD"], self.work).split("\n")
        self.assertIn("feature.txt", files)
        self.assertIn("main_only.txt", files)

    def test_overlap_is_refused_and_nothing_is_pushed(self):
        self.push_main("feature.txt", "changed on main\n", "conflicting main change")
        head = self.remote_head("feature")
        result = branch_sync.sync(self.work, "feature", head, "origin/main", "origin", False)
        self.assertEqual(result["status"], "refused")
        self.assertEqual(result["reason"]["status"], "overlap")
        self.assertIn("feature.txt", result["reason"]["files"])
        self.assertEqual(self.remote_head("feature"), head)

    def test_stale_expected_head_is_rejected(self):
        old = self.remote_head("feature")
        run(["git", "checkout", "-q", "feature"], self.seed)
        commit(self.seed, "feature2.txt", "x\n", "newer work")
        run(["git", "push", "-q", "origin", "feature"], self.seed)
        run(["git", "checkout", "-q", "main"], self.seed)
        with self.assertRaises(branch_sync.GitError):
            branch_sync.sync(self.work, "feature", old, "origin/main", "origin", False)

    def test_up_to_date_branch_is_not_touched(self):
        head = self.remote_head("feature")
        self.push_main("other.txt", "x\n", "main moves on, feature not touched")
        run(["git", "fetch", "-q", "origin"], self.work)
        run(["git", "merge", "-q", "--no-edit", "origin/main"], self.seed)
        run(["git", "checkout", "-q", "feature"], self.seed)
        run(["git", "merge", "-q", "--no-edit", "main"], self.seed)
        run(["git", "push", "-q", "origin", "feature"], self.seed)
        run(["git", "checkout", "-q", "main"], self.seed)
        new_head = self.remote_head("feature")
        result = branch_sync.sync(self.work, "feature", new_head, "origin/main", "origin", False)
        self.assertIn(result["status"], ("up_to_date", "refused"))
        self.assertFalse(result.get("pushed", False))
        self.assertEqual(self.remote_head("feature"), new_head)
        self.assertIsNotNone(head)


if __name__ == "__main__":
    unittest.main()
