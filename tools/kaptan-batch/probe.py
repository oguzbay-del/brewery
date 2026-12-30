"""Measure how many Kaptan requests can run at the same time. Prints counts only."""
import json
import os
import threading
import time
import urllib.error
import urllib.request

URL = "https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions"
KEY = os.environ["KAPTAN_API_KEY"]
MODEL = "Qwen/Qwen4-35B-A3B-FP8"


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect())


def one(results, headers):
    body = {"model": MODEL, "max_tokens": 2500, "chat_template_kwargs": {"enable_thinking": False},
            "messages": [{"role": "user", "content": "Write the integers from 1 to 600, one per line."}]}
    request = urllib.request.Request(URL, data=json.dumps(body).encode(), method="POST",
                                     headers={"Authorization": "Bearer " + KEY,
                                              "Content-Type": "application/json"})
    started = time.time()
    found = {}
    try:
        with OPENER.open(request, timeout=600) as response:
            response.read()
            value, found = "ok", response.headers
    except urllib.error.HTTPError as error:
        detail = error.read(200).decode("utf-8", "replace").replace(KEY, "***")
        value, found = f"{error.code} {detail.split(chr(44) + chr(34) + 'ref')[0][:100]}", error.headers
    except Exception as error:
        value = type(error).__name__
    results.append((value, round(time.time() - started, 1)))
    for name in found:
        if any(word in name.lower() for word in ("limit", "retry", "concurr", "quota")):
            headers[name] = found[name]


for repeat in range(3):
    for size in (5, 10, 20):
        results, headers = [], {}
        threads = [threading.Thread(target=one, args=(results, headers)) for _ in range(size)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        counts = {}
        for value, _ in results:
            counts[value] = counts.get(value, 0) + 1
        times = sorted(seconds for value, seconds in results if value == "ok")
        print("probe", repeat, size, json.dumps(counts), "ok_seconds", times, headers, flush=True)
        time.sleep(20)
