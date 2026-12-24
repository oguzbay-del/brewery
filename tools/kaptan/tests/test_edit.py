import contextlib
import importlib.util
import http.client
import io
import json
from pathlib import Path
import subprocess
import tempfile
import unittest
import urllib.error
from unittest import mock

spec = importlib.util.spec_from_file_location("edit", Path(__file__).parents[1] / "edit.py")
edit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(edit)

PATCH = "diff --git a/a.txt b/a.txt\n--- a/a.txt\n+++ b/a.txt\n@@ -1 +1 @@\n-old\n+new\n"


class Response(io.BytesIO):
    pass


class Opener:
    def __init__(self, patch=PATCH):
        self.patch = patch
        self.calls = []

    def open(self, request, timeout):
        self.calls.append((request, timeout))
        return Response(json.dumps({"choices": [{"finish_reason": "stop", "message": {"content": self.patch}}],
                                    "usage": {"prompt_tokens": 5, "completion_tokens": 6}}).encode())


class EditTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)
        (self.root / "a.txt").write_text("old\n")
        self.prompt = self.root / "prompt"
        self.prompt.write_text("Replace old with new")

    def tearDown(self):
        self.tmp.cleanup()

    def test_one_request_and_real_git_apply(self):
        opener = Opener()
        result = edit.run(self.root, self.prompt, ["a.txt"], "test-key", opener)
        self.assertEqual((self.root / "a.txt").read_text(), "new\n")
        self.assertEqual(len(opener.calls), 1)
        request, timeout = opener.calls[0]
        self.assertEqual(request.full_url, edit.ENDPOINT)
        body = json.loads(request.data)
        self.assertEqual((body["model"], body["max_tokens"], timeout), (edit.MODEL, 8192, 90))
        self.assertEqual(body["chat_template_kwargs"], {"enable_thinking": False})
        self.assertEqual(result["usage"], {"prompt_tokens": 5, "completion_tokens": 6})
        self.assertEqual(len(result["diff_sha256"]), 64)

    def test_fenced_and_standard_diff_apply(self):
        for patch in ("```diff\n" + PATCH + "```\n", PATCH.split("\n", 1)[1]):
            (self.root / "a.txt").write_text("old\n")
            with self.subTest(patch=patch):
                edit.run(self.root, self.prompt, ["a.txt"], "test-key", Opener(patch))
                self.assertEqual((self.root / "a.txt").read_text(), "new\n")

    def test_explanations_and_invalid_fences_refused(self):
        for patch in ("Here is the patch:\n" + PATCH, "```diff\n" + PATCH,
                      "```diff\n" + PATCH + "```\nextra", PATCH + "explanation\n",
                      "--- a/../x\n+++ b/../x\n@@ -1 +1 @@\n-a\n+b\n"):
            with self.subTest(patch=patch), self.assertRaises(edit.EditError):
                edit.run(self.root, self.prompt, ["a.txt"], "test-key", Opener(patch))
            self.assertEqual((self.root / "a.txt").read_text(), "old\n")

    def test_adversarial_patches_never_apply(self):
        cases = [PATCH.replace("a.txt", "../a.txt"), PATCH.replace("a.txt", ".git/config"),
                 PATCH.replace("a.txt", "other.txt"), PATCH.replace("+++ b/a.txt", "+++ b/other.txt"),
                 PATCH.replace("--- a/a.txt", "rename from a.txt\n--- a/a.txt"),
                 PATCH.replace("--- a/a.txt", "old mode 100644\nnew mode 100755\n--- a/a.txt"),
                 PATCH.replace("@@ -1 +1 @@\n-old\n+new\n", "GIT binary patch\n"),
                 PATCH + PATCH, PATCH + "extra\n", PATCH.replace("-old", "-not present")]
        for patch in cases:
            with self.subTest(patch=patch), self.assertRaises(edit.EditError):
                edit.run(self.root, self.prompt, ["a.txt"], "test-key", Opener(patch))
            self.assertEqual((self.root / "a.txt").read_text(), "old\n")

    def test_symlink_and_protected_paths_refused_before_request(self):
        (self.root / "link").symlink_to(self.root / "a.txt")
        for target in ("link", "../a.txt", ".github/workflows/a", "tools/kaptan/edit.py", "gelistirme/dongu/a"):
            opener = Opener()
            with self.subTest(target=target), self.assertRaises((edit.EditError, OSError)):
                edit.run(self.root, self.prompt, [target], "test-key", opener)
            self.assertFalse(opener.calls)

    def test_provider_error_redacted_and_no_retry(self):
        class Failure:
            calls = 0
            def open(self, request, timeout):
                self.calls += 1
                raise urllib.error.HTTPError(request.full_url, 401, "secret body", {}, io.BytesIO(b"secret body"))
        failure = Failure()
        with self.assertRaises(edit.EditError) as caught:
            edit.run(self.root, self.prompt, ["a.txt"], "test-key", failure)
        self.assertNotIn("secret body", str(caught.exception))
        self.assertEqual(failure.calls, 1)

    def test_closed_targets(self):
        cases = ("ADR/file.md", "foo/AGENTS.md", "foo/CLAUDE.md", "OTURUM.md",
                 ".env.local", "foo/.envsecret", "web/baselines/x", "web/foo-snapshots/x",
                 "marketing-site/CHATGPT-SCOPE.md", "belgeler/GRISTORA-PROJE-TALIMATLARI.md",
                 "web/package.json", "web/e2e/visual/test.txt", "gelistirme/other.txt",
                 "foo/secrets/x", "foo/private.pem")
        for name in cases:
            self.assertFalse(edit.valid_path(name), name)

    def test_key_in_prompt_or_source_refused_before_http(self):
        for source in (False, True):
            self.prompt.write_text("task with test-key" if not source else "task")
            (self.root / "a.txt").write_text("test-key" if source else "old\n")
            opener = Opener()
            with self.assertRaises(edit.EditError):
                edit.run(self.root, self.prompt, ["a.txt"], "test-key", opener)
            self.assertEqual(opener.calls, [])

    def test_combined_input_limit_before_http(self):
        self.prompt.write_text("x" * 70000)
        (self.root / "a.txt").write_text("y" * 70000)
        opener = Opener()
        with self.assertRaises(edit.EditError):
            edit.run(self.root, self.prompt, ["a.txt"], "test-key", opener)
        self.assertEqual(opener.calls, [])
        self.prompt.write_text("x" * 66000)
        (self.root / "a.txt").write_text("old\n")
        opener = Opener()
        edit.run(self.root, self.prompt, ["a.txt"], "test-key", opener)
        self.assertEqual(len(opener.calls), 1)

    def test_incomplete_finish_does_not_apply(self):
        class Incomplete(Opener):
            def open(self, request, timeout):
                self.calls.append((request, timeout))
                return Response(json.dumps({"choices": [{"finish_reason": "length",
                    "message": {"content": PATCH}}]}).encode())
        opener = Incomplete()
        with self.assertRaises(edit.EditError):
            edit.run(self.root, self.prompt, ["a.txt"], "test-key", opener)
        self.assertEqual((self.root / "a.txt").read_text(), "old\n")
        self.assertEqual(len(opener.calls), 1)

    def test_redirect_handler_refuses_redirect(self):
        with self.assertRaises(edit.EditError):
            edit.NoRedirect().redirect_request(None, None, 302, "", {}, "https://elsewhere.invalid")

    def test_safe_cli_diagnostics_for_provider_failures(self):
        secret = "test-key-never-log"
        scenarios = [
            (json.dumps({"choices": [{"finish_reason": "length", "message": {"content": secret}}],
                         "usage": {"prompt_tokens": 42, "completion_tokens": 8192,
                                   "total_tokens": "not numeric"}}).encode(),
             {"error": "provider_finish", "finish_reason": "length",
              "usage": {"prompt_tokens": 42, "completion_tokens": 8192}}),
            (json.dumps({"choices": [{"finish_reason": secret, "message": {"content": secret}}],
                         "usage": {"prompt_tokens": True}}).encode(),
             {"error": "provider_finish", "finish_reason": "other"}),
            (json.dumps({"choices": [{"finish_reason": "stop", "message": {"content": secret}}],
                         "usage": {"total_tokens": 9}}).encode(),
             {"error": "provider_content", "finish_reason": "stop", "usage": {"total_tokens": 9}}),
            (json.dumps({"choices": [{"finish_reason": "stop", "message": {"content": "bad diff"}}],
                         "usage": {"total_tokens": 7}}).encode(),
             {"error": "diff_validation", "finish_reason": "stop", "usage": {"total_tokens": 7}}),
            (("invalid json " + secret).encode(), {"error": "response_parse"}),
        ]
        for raw, expected in scenarios:
            class RawOpener:
                calls = 0
                def open(self, request, timeout):
                    self.calls += 1
                    return Response(raw)
            opener = RawOpener()
            stderr = io.StringIO()
            argv = ["edit.py", "--repo", str(self.root), "--prompt-file", str(self.prompt), "--target", "a.txt"]
            with self.subTest(expected=expected), mock.patch.object(edit.sys, "argv", argv), \
                 mock.patch.dict(edit.os.environ, {"KAPTAN_API_KEY": secret}), \
                 mock.patch.object(edit.urllib.request, "build_opener", return_value=opener), \
                 contextlib.redirect_stderr(stderr):
                self.assertEqual(edit.main(), 1)
            # A ResourceWarning from the test HTTPError can precede the JSON line (Python 3.14).
            lines = [ln for ln in stderr.getvalue().splitlines() if ln.startswith("{")]
            self.assertEqual(len(lines), 1)
            self.assertEqual(json.loads(lines[0]), expected)
            self.assertNotIn(secret, stderr.getvalue())
            self.assertEqual(opener.calls, 1)
            self.assertEqual((self.root / "a.txt").read_text(), "old\n")

    def test_incomplete_read_is_redacted_in_cli(self):
        secret = "synthetic-key-never-log"
        class BrokenResponse(Response):
            def read(self, size=-1):
                raise http.client.IncompleteRead(secret.encode())
        class BrokenOpener:
            calls = 0
            def open(self, request, timeout):
                self.calls += 1
                return BrokenResponse()
        opener = BrokenOpener()
        stderr = io.StringIO()
        argv = ["edit.py", "--repo", str(self.root), "--prompt-file", str(self.prompt), "--target", "a.txt"]
        with mock.patch.object(edit.sys, "argv", argv), \
             mock.patch.dict(edit.os.environ, {"KAPTAN_API_KEY": secret}), \
             mock.patch.object(edit.urllib.request, "build_opener", return_value=opener), \
             contextlib.redirect_stderr(stderr):
            self.assertEqual(edit.main(), 1)
        self.assertEqual(json.loads(stderr.getvalue()), {"error": "provider_connection"})
        self.assertNotIn(secret, stderr.getvalue())
        self.assertEqual(opener.calls, 1)
        self.assertEqual((self.root / "a.txt").read_text(), "old\n")

    def test_git_rejection_retains_safe_usage(self):
        opener = Opener(PATCH.replace("-old", "-not present"))
        stderr = io.StringIO()
        argv = ["edit.py", "--repo", str(self.root), "--prompt-file", str(self.prompt), "--target", "a.txt"]
        with mock.patch.object(edit.sys, "argv", argv), \
             mock.patch.dict(edit.os.environ, {"KAPTAN_API_KEY": "test-key"}), \
             mock.patch.object(edit.urllib.request, "build_opener", return_value=opener), \
             contextlib.redirect_stderr(stderr):
            self.assertEqual(edit.main(), 1)
        self.assertEqual(json.loads(stderr.getvalue()), {"error": "git_apply", "finish_reason": "stop",
                         "usage": {"prompt_tokens": 5, "completion_tokens": 6}})
        self.assertEqual(len(opener.calls), 1)
        self.assertEqual((self.root / "a.txt").read_text(), "old\n")

    def test_target_change_during_request_refused(self):
        root = self.root
        class Change(Opener):
            def open(self, request, timeout):
                (root / "a.txt").write_text("changed\n")
                return super().open(request, timeout)
        with self.assertRaises(edit.EditError):
            edit.run(self.root, self.prompt, ["a.txt"], "test-key", Change())
        self.assertEqual((self.root / "a.txt").read_text(), "changed\n")

    def block(self, old="old", new="new", name="a.txt"):
        return f"File: {name}\n<<<<<<< SEARCH\n{old}\n=======\n{new}\n>>>>>>> REPLACE\n"

    def refuse(self, content, code, source="old\n"):
        (self.root / "a.txt").write_text(source)
        with self.subTest(content=content), self.assertRaises(edit.EditError) as caught:
            edit.run(self.root, self.prompt, ["a.txt"], "test-key", Opener(content))
        self.assertEqual(caught.exception.code, code)
        self.assertEqual((self.root / "a.txt").read_text(), source)

    def test_blocks_change_and_append(self):
        (self.root / "a.txt").write_text("one\n  two\nthree\n")
        (self.root / "b.txt").write_text("last")
        content = ("Here is the change.\n```\n" + self.block("  two", "  2\n  2b") + "```\n"
                   + self.block("  2b", "") + "**File: `b.txt`**\n<<<<<<< APPEND\nend\n>>>>>>> END\n")
        result = edit.run(self.root, self.prompt, ["a.txt", "b.txt"], "test-key", Opener(content))
        self.assertEqual((self.root / "a.txt").read_text(), "one\n  2\n\nthree\n")
        self.assertEqual((self.root / "b.txt").read_text(), "last\nend")
        self.assertEqual(result["usage"], {"prompt_tokens": 5, "completion_tokens": 6})

    def test_blocks_refused_without_a_write(self):
        self.refuse(self.block(name="other.txt"), "block_target")
        self.refuse(self.block(name="../a.txt"), "block_target")
        self.refuse(self.block(name=".github/workflows/x.yml"), "block_target")
        self.refuse(self.block("absent"), "block_not_found")
        self.refuse(self.block("ol"), "block_not_found")
        self.refuse(self.block(), "block_ambiguous", source="old\nold\n")
        self.refuse(self.block("old", "old"), "block_no_change")
        self.refuse(self.block(""), "block_format")
        self.refuse(self.block().replace(">>>>>>> REPLACE\n", ""), "block_format")
        self.refuse(self.block("old\n<<<<<<< SEARCH"), "block_format")
        self.refuse(self.block("old", "a\n=======\nb"), "block_format")
        self.refuse("File: a.txt\n<<<<<<< APPEND\n\n>>>>>>> END\n", "block_format")
        # A good block before a refused one also writes nothing.
        self.refuse(self.block() + self.block("absent"), "block_not_found")

    def test_each_block_needs_its_own_file_line(self):
        append = "<<<<<<< APPEND\nend\n>>>>>>> END\n"
        for head in ("", "**File:** b.txt\n", "### b.txt\n", "file: b.txt\n", "File: b.txt (second)\n"):
            (self.root / "b.txt").write_text("last\n")
            with self.subTest(head=head), self.assertRaises(edit.EditError) as caught:
                edit.run(self.root, self.prompt, ["a.txt", "b.txt"], "test-key",
                         Opener(self.block() + head + append))
            self.assertEqual(caught.exception.code, "block_format")
            self.assertEqual((self.root / "a.txt").read_text(), "old\n")
            self.assertEqual((self.root / "b.txt").read_text(), "last\n")
        # With one target there is no doubt about the file.
        edit.run(self.root, self.prompt, ["a.txt"], "test-key", Opener(append))
        self.assertEqual((self.root / "a.txt").read_text(), "old\nend\n")

    def test_empty_file_other_line_ends_and_bad_unicode(self):
        append = "File: a.txt\n<<<<<<< APPEND\nend\n>>>>>>> END\n"
        (self.root / "a.txt").write_text("")
        edit.run(self.root, self.prompt, ["a.txt"], "test-key", Opener("\ud800\n" + append))
        self.assertEqual((self.root / "a.txt").read_text(), "end\n")
        self.refuse(append.replace("end", "\ud800"), "block_format")
        (self.root / "a.txt").write_bytes(b"a\r\nb\r\n")
        with self.assertRaises(edit.EditError):
            edit.run(self.root, self.prompt, ["a.txt"], "test-key", Opener(append))
        self.assertEqual((self.root / "a.txt").read_bytes(), b"a\r\nb\r\n")

    def test_blocks_refused_when_a_target_changed(self):
        root = self.root
        class Change(Opener):
            def open(self, request, timeout):
                (root / "a.txt").write_text("old\nchanged\n")
                return super().open(request, timeout)
        with self.assertRaises(edit.EditError):
            edit.run(self.root, self.prompt, ["a.txt"], "test-key", Change(self.block()))
        self.assertEqual((self.root / "a.txt").read_text(), "old\nchanged\n")


if __name__ == "__main__":
    unittest.main()
