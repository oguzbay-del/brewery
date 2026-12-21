"""Tests for gristora_hook.py. Run: python3 -I -m unittest discover -s .claude/hooks"""
import io
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gristora_hook as h  # noqa: E402

# Build markers and secrets from parts, so that this file itself does not trip the hook.
SKIP = "it." + "skip"
IGNORE = "#[" + "ignore]"
FAKE_TOKEN = "gh" + "p_" + "A" * 36


def call(mode, data, env=None):
    old = dict(os.environ)
    os.environ.update(env or {})
    out, err = io.StringIO(), io.StringIO()
    try:
        with redirect_stdout(out), redirect_stderr(err):
            code = h.MODES[mode](data)
    finally:
        os.environ.clear()
        os.environ.update(old)
    return code, out.getvalue(), err.getvalue()


def edit(path, old="", new="", tool="Edit"):
    return {"tool_name": tool, "tool_input": {
        "file_path": os.path.join(h.ROOT, path), "old_string": old, "new_string": new,
        "content": new}}


def bash(cmd):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}}


class PreEdit(unittest.TestCase):
    def test_plain_edit_allowed(self):
        self.assertEqual(call("pre-edit", edit("web/src/App.tsx", "a", "b"))[0], 0)

    def test_outside_repo_allowed(self):
        data = {"tool_name": "Edit", "tool_input": {"file_path": "/tmp/x.ts", "new_string": SKIP + "("}}
        self.assertEqual(call("pre-edit", data)[0], 0)

    def test_baseline_blocked(self):
        code, _, err = call("pre-edit", edit("web/e2e/visual/home-snapshots/a.png", "", "x", "Write"))
        self.assertEqual(code, 2)
        self.assertIn("baseline", err)

    def test_secret_blocked(self):
        code, _, err = call("pre-edit", edit("web/src/api.ts", "", "const t = '" + FAKE_TOKEN + "'"))
        self.assertEqual(code, 2)
        self.assertIn("GitHub token", err)

    def test_new_skip_marker_blocked(self):
        code, _, _ = call("pre-edit", edit("web/src/a.test.ts", "it('x', f)", SKIP + "('x', f)"))
        self.assertEqual(code, 2)

    def test_rust_ignore_blocked(self):
        code, _, _ = call("pre-edit", edit("sunucu/crates/api/tests/a.rs", "#[test]", "#[test]\n" + IGNORE))
        self.assertEqual(code, 2)

    def test_existing_marker_kept_allowed(self):
        text = SKIP + "('x', f)"
        self.assertEqual(call("pre-edit", edit("web/src/a.test.ts", text, text + "\n// note"))[0], 0)

    def test_marker_removal_allowed(self):
        self.assertEqual(call("pre-edit", edit("web/src/a.test.ts", SKIP + "('x', f)", "it('x', f)"))[0], 0)

    def test_skip_override(self):
        data = edit("web/src/a.test.ts", "it('x', f)", SKIP + "('x', f)")
        self.assertEqual(call("pre-edit", data, {"GRISTORA_TEST_ATLAMA": "izinli"})[0], 0)

    def test_markdown_not_checked(self):
        self.assertEqual(call("pre-edit", edit("REVIEW.md", "", SKIP + "("))[0], 0)

    def test_class_c_warn_by_default(self):
        self.assertEqual(call("pre-edit", edit("sunucu/crates/db/migrations/0001.sql", "a", "b"))[0], 0)

    def test_class_c_block_mode(self):
        data = edit("sunucu/crates/db/migrations/0001.sql", "a", "b")
        self.assertEqual(call("pre-edit", data, {"GRISTORA_C_YOLU": "engelle"})[0], 2)

    def test_write_compares_with_file(self):
        with tempfile.NamedTemporaryFile("w", suffix=".test.ts", dir=h.ROOT, delete=False) as fh:
            fh.write(SKIP + "('x', f)\n")
        try:
            name = os.path.basename(fh.name)
            same = edit(name, "", SKIP + "('x', f)\nit('y', g)\n", "Write")
            self.assertEqual(call("pre-edit", same)[0], 0)
            more = edit(name, "", SKIP + "('x', f)\n" + SKIP + "('y', g)\n", "Write")
            self.assertEqual(call("pre-edit", more)[0], 2)
        finally:
            os.unlink(fh.name)


class PreBash(unittest.TestCase):
    def test_normal_push_allowed(self):
        self.assertEqual(call("pre-bash", bash("git push -u origin claude/x"))[0], 0)

    def test_force_push_blocked(self):
        for cmd in ("git push --force origin x", "git push -f", "git fetch && git push -uf origin x",
                    "git push origin +x"):
            self.assertEqual(call("pre-bash", bash(cmd))[0], 2, cmd)

    def test_lease_allowed(self):
        self.assertEqual(call("pre-bash", bash("git push --force-with-lease origin claude/x"))[0], 0)

    def test_update_snapshots_blocked(self):
        self.assertEqual(call("pre-bash", bash("npx playwright test --update-snapshots"))[0], 2)

    def test_terraform(self):
        self.assertEqual(call("pre-bash", bash("terraform plan"))[0], 0)
        self.assertEqual(call("pre-bash", bash("cd altyapi/terraform && terraform apply"))[0], 2)


class Post(unittest.TestCase):
    def test_class_c_note(self):
        code, out, _ = call("post-edit", edit("sunucu/crates/db/migrations/none.sql"))
        self.assertEqual(code, 0)
        self.assertIn("class C", json.loads(out)["hookSpecificOutput"]["additionalContext"])

    def test_plain_file_quiet(self):
        code, out, _ = call("post-edit", edit("belgeler/none.md"))
        self.assertEqual((code, out), (0, ""))

    def test_test_removal_note(self):
        code, out, _ = call("post-bash", bash("git rm web/src/a.test.ts"))
        self.assertEqual(code, 0)
        self.assertIn("removed a test", out)
        self.assertEqual(call("post-bash", bash("rm -rf web/dist"))[1], "")


class Main(unittest.TestCase):
    def test_bad_input_allows(self):
        sys.stdin = io.StringIO("not json")
        try:
            self.assertEqual(h.main(["x", "pre-edit"]), 0)
        finally:
            sys.stdin = sys.__stdin__


if __name__ == "__main__":
    unittest.main()
