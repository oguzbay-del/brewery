import os
import shutil
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'full_diff_gate.py'
TRUSTED = ROOT / 'trusted'


class FullDiffTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.repo = Path(self.temp.name) / 'repo'
        self.repo.mkdir()
        self.trusted = TRUSTED
        if not self.trusted.is_dir():
            self.trusted = Path(self.temp.name) / 'trusted'
            self.trusted.mkdir()
            repo_root = ROOT.parents[1]
            shutil.copy(repo_root / '.github/scripts/deepseek-gate.py', self.trusted / 'deepseek-gate.py')
            shutil.copy(repo_root / '.github/korumali-yollar.txt', self.trusted / 'korumali-yollar.txt')
        self.git('init', '-q')
        self.git('config', 'user.email', 'test@example.org')
        self.git('config', 'user.name', 'test')
        self.write('web/allowed.txt', 'original\n')
        self.write('.github/closed.txt', 'closed\n')
        self.git('add', '.')
        self.git('commit', '-qm', 'base')
        self.git('update-ref', 'refs/remotes/origin/main', 'HEAD')
        self.body = Path(self.temp.name) / 'body.md'
        self.body.write_text('## Hedef Dosyalar\n- `web/allowed.txt`\n')

    def git(self, *args):
        return subprocess.run(['git', *args], cwd=self.repo, check=True,
                              stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout

    def write(self, path, value):
        p = self.repo / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(value)

    def commit(self):
        self.git('add', '-A')
        self.git('commit', '-qm', 'change')

    def check(self, *args):
        return subprocess.run([sys.executable, '-I', str(SCRIPT), str(self.body),
                               '--trusted', str(self.trusted), '--default-branch', 'main', *args],
                              cwd=self.repo, text=True, capture_output=True)

    def test_no_change_and_valid_committed_or_untracked(self):
        self.assertEqual(self.check().returncode, 3)
        self.write('web/allowed.txt', 'changed\n')
        self.commit()
        self.assertEqual(self.check().stdout, 'web/allowed.txt\n')
        self.write('web/extra.txt', 'new file\n')
        result = self.check()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(set(result.stdout.splitlines()), {'web/allowed.txt', 'web/extra.txt'})

    def test_committed_forbidden_file(self):
        self.write('.github/closed.txt', 'bad\n')
        self.commit()
        self.assertEqual(self.check().returncode, 1)

    def test_worker_cannot_change_its_own_control_files(self):
        self.write('tools/kaptan/queue_guard.py', 'print("changed")\n')
        self.body.write_text('## Hedef Dosyalar\n- `tools/kaptan/queue_guard.py`\n')
        self.commit()
        self.assertEqual(self.check('--class-c').returncode, 1)

    def test_rename_closed_old_path_is_rejected(self):
        self.git('mv', '.github/closed.txt', 'web/moved.txt')
        self.commit()
        self.assertEqual(self.check().returncode, 1)

    def test_symlink_and_submodule_rejected(self):
        (self.repo / 'web/allowed.txt').unlink()
        os.symlink('other.txt', self.repo / 'web/allowed.txt')
        self.assertEqual(self.check().returncode, 1)
        (self.repo / 'web/allowed.txt').unlink()
        self.git('checkout', '--', 'web/allowed.txt')
        self.git('update-index', '--add', '--cacheinfo', '160000,' + self.git('rev-parse', 'HEAD').decode().strip() + ',web/submodule')
        self.assertEqual(self.check().returncode, 1)

    def test_staged_forbidden_change_hidden_by_worktree(self):
        self.write('.github/closed.txt', 'staged bad\n')
        self.git('add', '.github/closed.txt')
        self.write('.github/closed.txt', 'closed\n')
        self.assertEqual(self.check().returncode, 1)

    def test_invalid_body_or_missing_base_fail_closed(self):
        self.body.write_text('no targets')
        self.assertEqual(self.check().returncode, 1)
        self.body.write_text('## Hedef Dosyalar\n- `web/allowed.txt`\n')
        self.git('update-ref', '-d', 'refs/remotes/origin/main')
        self.assertEqual(self.check().returncode, 1)


if __name__ == '__main__':
    unittest.main()
