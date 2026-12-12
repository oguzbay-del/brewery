import io
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock
import urllib.error

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pilot


PATCH = "diff --git a/example.txt b/example.txt\n--- a/example.txt\n+++ b/example.txt\n@@ -1 +1 @@\n-old\n+new\n"
KEY = "test-only-secret"


def provider(content=PATCH, finish="stop", usage=None):
    body = {"choices": [{"message": {"content": content}, "finish_reason": finish}]}
    if usage is not None:
        body["usage"] = usage
    response = io.BytesIO(json.dumps(body).encode())
    opener = Mock()
    opener.open.return_value = response
    return opener


class PilotTests(unittest.TestCase):
    def test_single_request_has_fixed_destination_model_and_output_limit(self):
        opener = provider(usage={"total_tokens": 20, "provider_text": KEY})
        patch, usage = pilot.generate("Allowed target: example.txt", KEY, opener)
        self.assertEqual(patch, PATCH)
        self.assertEqual(usage, {"total_tokens": 20})
        opener.open.assert_called_once()
        request = opener.open.call_args.args[0]
        self.assertEqual(request.full_url, pilot.ENDPOINT)
        self.assertEqual(request.get_header("Authorization"), "Bearer " + KEY)
        payload = json.loads(request.data)
        self.assertEqual(payload["model"], pilot.MODEL)
        self.assertEqual(payload["max_tokens"], 4096)
        self.assertFalse(payload["stream"])
        self.assertNotIn(KEY, request.data.decode())

    def test_http_failure_is_redacted_and_not_retried(self):
        opener = Mock()
        opener.open.side_effect = urllib.error.HTTPError(
            pilot.ENDPOINT, 401, KEY, {}, io.BytesIO(KEY.encode())
        )
        with self.assertRaisesRegex(pilot.PilotError, "Provider HTTP error 401. No retry."):
            pilot.generate("task", KEY, opener)
        opener.open.assert_called_once()

    def test_missing_key_and_oversized_prompt_make_no_request(self):
        opener = Mock()
        for prompt, key in [("task", ""), ("", KEY), ("x" * 65537, KEY)]:
            with self.assertRaises(pilot.PilotError):
                pilot.generate(prompt, key, opener)
        opener.open.assert_not_called()

    def test_incomplete_non_diff_and_secret_echo_are_rejected(self):
        for content, finish in [(PATCH, "length"), ("No patch", "stop"), (PATCH + KEY, "stop")]:
            with self.subTest(content=content, finish=finish):
                with self.assertRaises(pilot.PilotError):
                    pilot.generate("task", KEY, provider(content, finish))

    def test_code_fence_and_standard_unified_diff_are_normalized(self):
        plain = PATCH.split("\n", 1)[1]
        for text in [PATCH, "  " + PATCH, "\x60\x60\x60diff\n" + PATCH + "\x60\x60\x60", plain,
                     "\x60\x60\x60patch\n" + plain + "\x60\x60\x60"]:
            with self.subTest(text=text):
                patch, _ = pilot.generate("task", KEY, provider(text))
                self.assertEqual(patch, PATCH)

    def test_preface_unclosed_fence_and_path_traversal_are_rejected(self):
        for text in ["Here is the fix:\n" + PATCH, "\x60\x60\x60diff\n" + PATCH,
                     "--- a/../outside\n+++ b/../outside\n@@ -1 +1 @@\n-x\n+y\n"]:
            with self.assertRaises(pilot.PilotError):
                pilot.generate("task", KEY, provider(text))

    def test_redirect_is_refused(self):
        with self.assertRaisesRegex(pilot.PilotError, "redirect refused"):
            pilot.NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.com")

    def test_invalid_json_is_rejected(self):
        opener = Mock()
        opener.open.return_value = io.BytesIO(b"invalid")
        with self.assertRaisesRegex(pilot.PilotError, "invalid completion"):
            pilot.generate("task", KEY, opener)


if __name__ == "__main__":
    unittest.main()
