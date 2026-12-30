"""Diagnose the two model APIs: status, finish reason and token counts only."""
import json
import os
import time
import urllib.error
import urllib.request

KAPTAN = ("https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions",
          os.environ.get("KAPTAN_API_KEY", ""))
DEEPSEEK = ("https://api.deepseek.com/chat/completions", os.environ.get("DEEPSEEK_API_KEY", ""))
TASK = "Write a Rust axum handler with sqlx that lists rows of a table with pagination. Code only."


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect())


def one(label, target, body):
    url, key = target
    body = {"stream": False, "messages": [{"role": "user", "content": TASK}], **body}
    request = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"Authorization": "Bearer " + key,
                                              "Content-Type": "application/json"})
    started = time.time()
    try:
        with OPENER.open(request, timeout=600) as response:
            data = json.loads(response.read())
        choice = data["choices"][0]
        message = choice.get("message", {})
        print(label, "ok", round(time.time() - started, 1), choice.get("finish_reason"),
              json.dumps(data.get("usage")), "content_chars", len(message.get("content") or ""),
              flush=True)
    except urllib.error.HTTPError as error:
        print(label, error.code, error.read(300).decode("utf-8", "replace").replace(key, "***"), flush=True)
    except Exception as error:
        print(label, type(error).__name__, round(time.time() - started, 1), flush=True)


one("kaptan-small", KAPTAN, {"model": "Qwen/Qwen4-35B-A3B-FP8", "max_tokens": 500,
                             "chat_template_kwargs": {"enable_thinking": False}})
one("kaptan-think", KAPTAN, {"model": "Qwen/Qwen4-35B-A3B-FP8", "max_tokens": 8000,
                             "chat_template_kwargs": {"enable_thinking": True}})
one("kaptan-27b", KAPTAN, {"model": "Qwen/Qwen3.8-27B", "max_tokens": 500,
                           "chat_template_kwargs": {"enable_thinking": False}})
one("deepseek-default", DEEPSEEK, {"model": "deepseek-flash", "max_tokens": 4000})
one("deepseek-nothink", DEEPSEEK, {"model": "deepseek-flash", "max_tokens": 4000,
                                   "thinking": {"type": "disabled"}})
