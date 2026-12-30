"""Time the same requests on Kaptan and DeepSeek. Prints timings and token counts only."""
import json
import os
import threading
import time
import urllib.error
import urllib.request

PROVIDERS = {
    "kaptan": ("https://kaptanprod.isnet.net.tr/api/v1/inference/v1/chat/completions",
               "Qwen/Qwen4-35B-A3B-FP8", os.environ.get("KAPTAN_API_KEY", "")),
    "deepseek": ("https://api.deepseek.com/chat/completions", "deepseek-flash",
                 os.environ.get("DEEPSEEK_API_KEY", "")),
}
TASK = ("Write one Astro component src/components/ui/Card.astro with props (variant, title, text, "
        "href, icon), scoped CSS with design tokens, hover, focus and responsive rules, then a "
        "second component SectionHeader.astro. Strict TypeScript. Code only.")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


OPENER = urllib.request.build_opener(NoRedirect())


def one(name, results):
    url, model, key = PROVIDERS[name]
    body = {"model": model, "max_tokens": 6000, "stream": False,
            "messages": [{"role": "user", "content": TASK}]}
    request = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST",
                                     headers={"Authorization": "Bearer " + key,
                                              "Content-Type": "application/json"})
    started = time.time()
    usage, finish = {}, ""
    try:
        with OPENER.open(request, timeout=600) as response:
            data = json.loads(response.read())
        usage, value = data.get("usage") or {}, "ok"
        finish = data["choices"][0].get("finish_reason")
    except urllib.error.HTTPError as error:
        value = str(error.code) + " " + error.read(120).decode("utf-8", "replace").replace(key, "***")
    except Exception as error:
        value = type(error).__name__
    results.append((value, round(time.time() - started, 1), usage.get("prompt_tokens", 0),
                    usage.get("completion_tokens", 0), finish))


for name, sizes in (("kaptan", (1, 1, 3)), ("deepseek", (1, 1, 3, 10, 30))):
    if not PROVIDERS[name][2]:
        print("probe", name, "no key", flush=True)
        continue
    for size in sizes:
        results = []
        started = time.time()
        threads = [threading.Thread(target=one, args=(name, results)) for _ in range(size)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join()
        wall = round(time.time() - started, 1)
        good = [r for r in results if r[0] == "ok"]
        out = sum(r[3] for r in good)
        print("probe", name, "parallel", size, "ok", len(good), "wall_s", wall,
              "call_s", sorted(r[1] for r in good)[:5], "out_tok", out,
              "tok_per_s_total", round(out / wall), "in_tok", sum(r[2] for r in good),
              "finish", sorted({r[4] for r in good}),
              "errors", sorted({r[0][:90] for r in results if r[0] != "ok"}), flush=True)
