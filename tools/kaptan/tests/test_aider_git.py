from pathlib import Path
import os
import shutil
import stat
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import aider_git

WRAPPER = Path(__file__).resolve().parents[1] / "aider_git.py"
GIT = shutil.which("git")


class SubcommandTest(unittest.TestCase):
    def test_plain_subcommand(self):
        self.assertEqual(aider_git.subcommand(["add", "a.swift"]), "add")

    def test_global_options_are_skipped(self):
        args = ["-c", "core.quotepath=false", "-C", "/repo", "--no-pager", "add", "x"]
        self.assertEqual(aider_git.subcommand(args), "add")
        self.assertEqual(aider_git.subcommand(["--git-dir=/r/.git", "status"]), "status")

    def test_no_subcommand(self):
        self.assertIsNone(aider_git.subcommand(["--version"]))
        self.assertIsNone(aider_git.subcommand([]))

    def test_add_as_value_is_not_the_subcommand(self):
        self.assertEqual(aider_git.subcommand(["-c", "add", "status"]), "status")


class MainTest(unittest.TestCase):
    def test_add_does_not_run_git(self):
        calls = []
        code = aider_git.main(["git", "add", "/repo/new.swift"], execv=lambda *a: calls.append(a))
        self.assertEqual(code, 0)
        self.assertEqual(calls, [])

    def test_other_commands_run_real_git_unchanged(self):
        calls = []
        os.environ["KAPTAN_REAL_GIT"] = "/usr/bin/git"
        try:
            aider_git.main(["git", "status", "--porcelain"], execv=lambda *a: calls.append(a))
        finally:
            del os.environ["KAPTAN_REAL_GIT"]
        self.assertEqual(calls, [("/usr/bin/git", ["/usr/bin/git", "status", "--porcelain"])])

    def test_wrapper_is_never_the_real_git(self):
        os.environ["KAPTAN_REAL_GIT"] = str(WRAPPER)
        try:
            self.assertEqual(aider_git.main(["git", "status"], execv=lambda *a: None), 127)
        finally:
            del os.environ["KAPTAN_REAL_GIT"]


@unittest.skipIf(GIT is None or os.geteuid() == 0, "needs git and a non-root user")
class ReadOnlyRepositoryTest(unittest.TestCase):
    """Reproduce the coding step: .git is read-only and the model writes a new file."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name)
        env = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_NOSYSTEM": "1"}
        self.env = env
        for cmd in (["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit",
                                     "-q", "--allow-empty", "-m", "base"]):
            subprocess.run([GIT, *cmd], cwd=self.repo, env=env, check=True)
        self._chmod_git(False)

    def tearDown(self):
        self._chmod_git(True)
        self.tmp.cleanup()

    def _chmod_git(self, writable):
        for root, dirs, files in os.walk(self.repo / ".git"):
            for name in dirs + files + ["."]:
                path = os.path.join(root, name)
                mode = os.stat(path).st_mode
                os.chmod(path, mode | stat.S_IWUSR if writable else mode & ~0o222)

    def run_git(self, exe, *args):
        return subprocess.run([str(exe), *args], cwd=self.repo, env=self.env,
                              capture_output=True, text=True)

    def test_real_git_add_fails_on_read_only_git(self):
        (self.repo / "New.swift").write_text("")
        self.assertNotEqual(self.run_git(GIT, "add", "New.swift").returncode, 0)

    def test_wrapper_add_succeeds_and_file_stays_untracked(self):
        (self.repo / "New.swift").write_text("")
        self.assertEqual(self.run_git(WRAPPER, "add", "New.swift").returncode, 0)
        status = self.run_git(WRAPPER, "status", "--porcelain", "--untracked-files=all")
        self.assertEqual(status.returncode, 0)
        self.assertEqual(status.stdout.strip(), "?? New.swift")

    def test_wrapper_passes_version_through(self):
        out = self.run_git(WRAPPER, "version")
        self.assertEqual(out.returncode, 0)
        self.assertTrue(out.stdout.startswith("git version"))


class WorkflowWiringTest(unittest.TestCase):
    def test_coding_step_uses_the_trusted_wrapper(self):
        root = Path(__file__).resolve().parents[3]
        workflow = (root / ".github/workflows/deepseek-agent.yml").read_text()
        copy = 'git show "origin/$DEFAULT_BRANCH:tools/kaptan/aider_git.py" > "$trusted/aider-git.py"'
        self.assertIn(copy, workflow)
        self.assertIn('GIT_PYTHON_GIT_EXECUTABLE="$TRUSTED/aider-git.py"', workflow)
        self.assertIn("--no-dirty-commits", workflow)
        # .git stays read-only for the editor.
        self.assertIn("chmod -R a-w .git", workflow)


if __name__ == "__main__":
    unittest.main()
