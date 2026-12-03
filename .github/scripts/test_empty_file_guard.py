"""Tests for empty-file-guard.py. Run: python3 -I .github/scripts/test_empty_file_guard.py"""
import importlib.util
import os
import subprocess
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("guard", os.path.join(HERE, "empty-file-guard.py"))
guard = importlib.util.module_from_spec(spec)
spec.loader.exec_module(guard)


class Guard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = self.tmp.name
        self.git("init", "-q")
        self.git("config", "user.email", "test@example.invalid")
        self.git("config", "user.name", "Test")
        self.write("keep.txt", "keep")
        self.write("rename-me.txt", "")
        self.write("trim-me.txt", "content")
        self.write("delete-me.txt", "content")
        self.base = self.commit("base")

    def tearDown(self):
        self.tmp.cleanup()

    def git(self, *args):
        return subprocess.run(["git", "-C", self.repo, *args], check=True,
                              capture_output=True, text=True).stdout.strip()

    def write(self, path, text):
        full = os.path.join(self.repo, path)
        os.makedirs(os.path.dirname(full) or self.repo, exist_ok=True)
        with open(full, "w", encoding="utf-8") as handle:
            handle.write(text)

    def commit(self, message):
        self.git("add", "-A")
        self.git("commit", "-q", "--allow-empty", "-m", message)
        return self.git("rev-parse", "HEAD")

    def test_new_and_truncated_files_fail(self):
        self.write("tests/new.test.mjs", "")
        self.write("trim-me.txt", "")
        head = self.commit("head")
        self.assertEqual(guard.empty_files(self.repo, self.base, head),
                         ["tests/new.test.mjs", "trim-me.txt"])
        self.assertEqual(guard.main(["check", "--repo", self.repo, "--base", self.base]), 1)

    def test_gitkeep_deleted_and_unchanged_empty_files_pass(self):
        self.write("dir/.gitkeep", "")
        os.remove(os.path.join(self.repo, "delete-me.txt"))
        self.write("keep.txt", "changed")
        head = self.commit("head")
        # rename-me.txt was empty at the base and did not change.
        self.assertEqual(guard.empty_files(self.repo, self.base, head), [])
        self.assertEqual(guard.main(["check", "--repo", self.repo, "--base", self.base]), 0)

    def test_renamed_empty_file_fails(self):
        self.git("mv", "rename-me.txt", "moved.txt")
        head = self.commit("head")
        self.assertEqual(guard.empty_files(self.repo, self.base, head), ["moved.txt"])

    def test_symlink_is_ignored(self):
        os.symlink("keep.txt", os.path.join(self.repo, "link"))
        head = self.commit("head")
        self.assertEqual(guard.empty_files(self.repo, self.base, head), [])


if __name__ == "__main__":
    unittest.main()
