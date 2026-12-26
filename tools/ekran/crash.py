#!/usr/bin/env python3
"""Prints the signal and the top frames of one Apple crash report (.ips) on one line."""

import json
import sys

with open(sys.argv[1], encoding="utf-8") as handle:
    handle.readline()  # The first line is a separate JSON header.
    report = json.load(handle)
images = report.get("usedImages", [])
thread = report["threads"][report.get("faultingThread", 0)]
frames = []
for frame in thread.get("frames", [])[:12]:
    image = images[frame["imageIndex"]].get("name", "?") if frame.get("imageIndex") is not None else "?"
    frames.append(f"{image}:{frame.get('symbol', '?')[:60]}")
reason = report.get("exception", {}).get("type", "?")
info = " ".join(str(x) for x in report.get("asi", {}).values())[:300]
print(f"{reason} {info} | " + " < ".join(frames))
