"""Offline transport tests. No provider network calls."""
import json
from pathlib import Path
import sys
import unittest
import urllib.error

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from peer_review import ReviewError
from review_transport import request_review, NoRedirect, MAX_INPUT, MAX_RESPONSE


class Response:
    def __init__(self, data):
        self.data = data

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read(self, limit):
        return self.data[:limit]


class Client:
    def __init__(self, data):
        self.data = data
        self.calls = []

    def open(self, request, timeout):
        self.calls.append((request, timeout))
        if isinstance(self.data, Exception):
            raise self.data
        return Response(self.data)


def envelope(content='{"findings":[]}', finish="stop", **extra):
    return json.dumps({"choices": [{"finish_reason": finish,
                                    "message": {"content": content}}],
                       **extra}).encode()


class TransportTests(unittest.TestCase):
    def setUp(self):
        self.key = "test-secret-credential"
        self.lines = {"web/src/a.ts": {10}}

    def invoke(self, client, provider="kaptan", context="bounded diff"):
        return request_review(provider, context, self.lines, self.key, client)

    def test_fixed_provider_and_single_request(self):
        for actor, endpoint, model in [
            ("kaptan", "https://kaptan.isnet.net.tr/api/v1/inference/v1/chat/completions",
             "Qwen/Qwen3.8-27B-FP8"),
            ("deepseek", "https://api.deepseek.com/chat/completions", "deepseek-flash"),
        ]:
            client = Client(envelope(usage={"total_tokens": 12, "other": "ignore"}))
            self.assertEqual(self.invoke(client, actor), {"findings": [], "usage": {"total_tokens": 12}})
            self.assertEqual(len(client.calls), 1)
            request, timeout = client.calls[0]
            self.assertEqual(request.full_url, endpoint)
            self.assertEqual(request.get_method(), "POST")
            self.assertEqual(request.get_header("Authorization"), "Bearer " + self.key)
            payload = json.loads(request.data)
            self.assertEqual(payload["model"], model)
            self.assertEqual(timeout, 90)
            self.assertNotIn(self.key, request.data.decode())
            self.assertEqual("chat_template_kwargs" in payload, actor == "kaptan")

    def test_refuse_invalid_input_without_request(self):
        for actor, context in [("other", "diff"), ("kaptan", self.key),
                               ("kaptan", "x" * (MAX_INPUT + 1)), ("deepseek", "")]:
            client = Client(envelope())
            with self.assertRaises(ReviewError):
                self.invoke(client, actor, context)
            self.assertFalse(client.calls)

    def test_no_retry_on_http_failure(self):
        client = Client(urllib.error.URLError(self.key))
        with self.assertRaisesRegex(ReviewError, "^Provider request failed[.]$"):
            self.invoke(client)
        self.assertEqual(len(client.calls), 1)

    def test_redirect_refused(self):
        with self.assertRaises(ReviewError):
            NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.org")

    def test_invalid_responses(self):
        for raw in [b"not json", b"x" * (MAX_RESPONSE + 1),
                    envelope(finish="length"), envelope('{"approve":true}'),
                    envelope('{"findings":[{"severity":"P1","path":"web/src/a.ts","line":99,"message":"bad"}]}')]:
            with self.subTest(raw=raw[:80]), self.assertRaises(ReviewError):
                self.invoke(Client(raw))

    def test_decoded_credential_refused(self):
        content = ('{"findings":[{"severity":"P1","path":"web/src/a.ts",'
                   '"line":10,"message":"test-secret-credent\\u0069al"}]}')
        with self.assertRaises(ReviewError):
            self.invoke(Client(envelope(content)))

    def test_tool_call_refused(self):
        data = {"choices": [{"finish_reason": "stop",
                            "message": {"content": '{"findings":[]}',
                                        "tool_calls": [{"id": "x"}]}}]}
        with self.assertRaises(ReviewError):
            self.invoke(Client(json.dumps(data).encode()))


if __name__ == "__main__":
    unittest.main()
