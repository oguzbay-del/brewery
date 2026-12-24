"""Offline transport tests. No provider network calls."""
import http.client
import json
from pathlib import Path
import sys
import unittest
import urllib.error
import urllib.request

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

    def test_output_limit_has_its_own_label(self):
        with self.assertRaisesRegex(ReviewError, "output limit reached"):
            self.invoke(Client(envelope(finish="length")), "deepseek")

    def test_fixed_provider_and_single_request(self):
        for actor, endpoint, model in [
            ("kaptan", "https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions",
             "Qwen/Qwen4-35B-A3B-FP8"),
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
            self.assertEqual(timeout, {"kaptan": 90, "deepseek": 270}[actor])
            self.assertEqual(json.loads(request.data)["max_tokens"],
                             {"kaptan": 4096, "deepseek": 24576}[actor])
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

    def test_function_call_refused(self):
        data = {"choices": [{"finish_reason": "stop",
                            "message": {"content": '{"findings":[]}',
                                        "function_call": {"name": "x"}}}]}
        with self.assertRaises(ReviewError):
            self.invoke(Client(json.dumps(data).encode()))

    def test_network_errors_refused(self):
        for error in (OSError("down"), http.client.HTTPException("bad"),
                      urllib.error.HTTPError("https://x", 500, "err", {}, None)):
            with self.subTest(error=type(error).__name__):
                with self.assertRaisesRegex(ReviewError, "^Provider request failed[.]$"):
                    self.invoke(Client(error))

    def test_oversized_read_is_bounded(self):
        sizes = []

        class Spy(Response):
            def read(self, limit):
                sizes.append(limit)
                return super().read(limit)

        class SpyClient(Client):
            def open(self, request, timeout):
                return Spy(self.data)

        self.invoke(SpyClient(envelope()))
        self.assertEqual(sizes, [MAX_RESPONSE + 1])

    def test_multiple_choices_refused(self):
        choice = {"finish_reason": "stop", "message": {"content": '{"findings":[]}'}}
        for choices in ([choice, choice], [], "x"):
            with self.subTest(choices=choices), self.assertRaises(ReviewError):
                self.invoke(Client(json.dumps({"choices": choices}).encode()))

    def test_usage_keeps_only_integers(self):
        usage = {"prompt_tokens": 5, "completion_tokens": True,
                 "total_tokens": 7.5}
        result = self.invoke(Client(envelope(usage=usage)))
        self.assertEqual(result["usage"], {"prompt_tokens": 5})
        result = self.invoke(Client(envelope(usage="bad")))
        self.assertEqual(result["usage"], {})

    def test_valid_finding_and_numeric_usage(self):
        content = ('{"findings":[{"severity":"P2","path":"web/src/a.ts",'
                   '"line":10,"message":"Check the null case."}]}')
        usage = {"prompt_tokens": 1, "completion_tokens": 2, "total_tokens": 3}
        result = self.invoke(Client(envelope(content, usage=usage)))
        self.assertEqual(result["usage"], usage)
        self.assertEqual(len(result["findings"]), 1)
        self.assertNotIn(self.key, json.dumps(result))

    def test_fenced_reply_is_accepted_and_prompt_forbids_fences(self):
        content = ('```json\n{"findings":[{"severity":"P2","path":"web/src/a.ts",'
                   '"line":10,"message":"Check the null case."}]}\n```')
        client = Client(envelope(content))
        result = self.invoke(client)
        self.assertEqual([f["line"] for f in result["findings"]], [10])
        system = json.loads(client.calls[0][0].data)["messages"][0]["content"]
        self.assertIn("Do not use Markdown or code fences.", system)

    def test_default_opener_has_no_proxy_and_no_redirect(self):
        built = []
        real = urllib.request.build_opener

        def spy(*handlers):
            built.extend(handlers)
            return Client(envelope())

        urllib.request.build_opener = spy
        try:
            request_review("kaptan", "diff", self.lines, self.key)
        finally:
            urllib.request.build_opener = real
        proxies = [h for h in built if isinstance(h, urllib.request.ProxyHandler)]
        self.assertEqual(len(proxies), 1)
        self.assertEqual(proxies[0].proxies, {})
        self.assertTrue(any(isinstance(h, NoRedirect) for h in built))


if __name__ == "__main__":
    unittest.main()
