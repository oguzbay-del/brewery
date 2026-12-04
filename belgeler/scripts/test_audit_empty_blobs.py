"""Run with python3 -m unittest discover -s belgeler/scripts."""

import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("audit-empty-blobs.py")


class AuditTests(unittest.TestCase):
    def test_diff_handles_new_truncated_renamed_and_deleted_files(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)

            def git(*args):
                return subprocess.check_output(["git", *args], cwd=root).decode().strip()

            git("init", "-q")
            git("config", "user.email", "fixture@example.invalid")
            git("config", "user.name", "Fixture")
            for name, content in {"old-empty": "", "truncate": "text", "remove": "", "rename": ""}.items():
                (root / name).write_text(content)
            git("add", ".")
            git("commit", "-qm", "base")
            base = git("rev-parse", "HEAD")
            (root / "new\nempty").touch()
            (root / "truncate").write_text("")
            (root / "remove").unlink()
            (root / "rename").rename(root / "renamed-empty")
            (root / "real").write_text("code")
            git("add", "-A")
            git("commit", "-qm", "head")
            command = [sys.executable, str(SCRIPT), "HEAD", "--base", base]
            output = subprocess.check_output(command, cwd=root)
            result = json.loads(output)
            self.assertEqual(result["paths"], ["new\nempty", "renamed-empty", "truncate"])
            self.assertEqual(result["blob_count"], 4)
            self.assertEqual(result["empty_blob_count"], 3)
            self.assertEqual(output, subprocess.check_output(command, cwd=root))
            flagged = subprocess.run(command + ["--fail-on-empty"], cwd=root, capture_output=True)
            self.assertEqual(flagged.returncode, 1)
            self.assertEqual(json.loads(flagged.stdout)["paths"], result["paths"])
            # A clean comparison must succeed despite unchanged empty placeholders.
            clean = subprocess.run([sys.executable, str(SCRIPT), "HEAD", "--base", "HEAD",
                                    "--fail-on-empty"], cwd=root, capture_output=True)
            self.assertEqual(clean.returncode, 0)
            self.assertEqual(json.loads(clean.stdout)["empty_blob_count"], 0)
            failed = subprocess.run([sys.executable, str(SCRIPT), "HEAD", "--base", "missing"],
                                    cwd=root, capture_output=True)
            self.assertNotEqual(failed.returncode, 0)
            self.assertEqual(failed.stdout, b"")


if __name__ == "__main__":
    unittest.main()
