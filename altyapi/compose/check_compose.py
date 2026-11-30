"""Lint the compose file of this directory.

This script uses the Python standard library only. It reads the YAML subset
that this compose file uses: block mappings, block sequences, flow sequences,
flow mappings, comments, quoted scalars and aliases. It does not resolve
merge keys.

The checks:
1. Each image is pinned. The image has a tag, and the tag is not latest.
   A digest is pinned. A local image demleme/*:dev is allowed.
2. Each published port binds to 127.0.0.1.
3. Each long-running service has a healthcheck. A service is one-shot when
   its name is migrate or when it has restart "no".

Run: python3 -I altyapi/compose/check_compose.py [PATH]
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

LOOPBACK = "127.0.0.1"
LOCAL_IMAGE_PREFIX = "demleme/"
ONE_SHOT_NAMES = frozenset({"migrate"})
ONE_SHOT_RESTART = "no"
PORT_FIELDS = frozenset(
    {"target", "published", "host_ip", "protocol", "mode", "name", "app_protocol"}
)

_KEY_RE = re.compile(r"^(?P<indent> *)(?P<key>[A-Za-z0-9_.-]+):(?P<rest>.*)$")
_NAME_RE = re.compile(r"^ *(?P<name>[A-Za-z0-9][A-Za-z0-9_.-]*): *(?:#.*)?$")

DEFAULT_FILE = Path(__file__).with_name("compose.yaml")


def _indent(line):
    return len(line) - len(line.lstrip(" "))


def _clean(text):
    """Remove a trailing comment from a plain scalar."""
    index = text.find(" #")
    if index >= 0:
        text = text[:index]
    return text.rstrip()


def _scalar(text):
    value = _clean(text).strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in "\"'":
        value = value[1:-1]
    return value


def _split_flow(text):
    """Split a flow sequence or mapping body at the top-level commas."""
    parts = []
    current = []
    depth = 0
    quote = None
    for char in text:
        if quote is not None:
            current.append(char)
            if char == quote:
                quote = None
            continue
        if char in "\"'":
            quote = char
            current.append(char)
        elif char in "[{":
            depth += 1
            current.append(char)
        elif char in "]}":
            depth -= 1
            current.append(char)
        elif char == "," and depth == 0:
            parts.append("".join(current))
            current = []
        else:
            current.append(char)
    parts.append("".join(current))
    return parts


def _flow_sequence(text, problems, number):
    body = _scalar(text)
    if not (body.startswith("[") and body.endswith("]")):
        problems.append("line %d: cannot read the ports value" % number)
        return []
    inner = body[1:-1].strip()
    if not inner:
        return []
    items = []
    for part in _split_flow(inner):
        item = part.strip()
        if len(item) >= 2 and item[0] == item[-1] and item[0] in "\"'":
            item = item[1:-1]
        items.append(item)
    return items


def _flow_mapping(text):
    body = _scalar(text)
    if body.startswith("{") and body.endswith("}"):
        body = body[1:-1]
    fields = {}
    for part in _split_flow(body):
        key, separator, value = part.partition(":")
        if separator:
            fields[key.strip().strip("\"'")] = value.strip().strip("\"'")
    return fields


def parse_services(text):
    """Return the services and the syntax problems of the text.

    A service is a mapping with the keys name, image, ports, restart and
    healthcheck. ports is a list. An item is a string or a mapping.
    """
    services = []
    problems = []
    lines = text.splitlines()
    start = None
    for number, line in enumerate(lines):
        if _indent(line) != 0:
            continue
        if _clean(line).strip() == "services:":
            start = number + 1
            break
    if start is None:
        return services, ["compose file has no top-level services block"]
    name_indent = None
    key_indent = None
    service = None
    last_key = None
    port_map = None
    port_map_indent = None
    for number in range(start, len(lines)):
        line = lines[number]
        if "\t" in line:
            problems.append("line %d: tab character" % (number + 1))
            continue
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        indent = _indent(line)
        if indent == 0:
            break
        if name_indent is None:
            name_indent = indent
        if indent < name_indent:
            problems.append("line %d: unexpected indent" % (number + 1))
            continue
        if indent == name_indent:
            match = _NAME_RE.match(line)
            if match is None:
                problems.append("line %d: cannot read a service name" % (number + 1))
                service = None
                continue
            service = {
                "name": match.group("name"),
                "image": None,
                "ports": [],
                "restart": None,
                "healthcheck": False,
            }
            services.append(service)
            key_indent = None
            last_key = None
            port_map = None
            port_map_indent = None
            continue
        if service is None:
            problems.append("line %d: a service key has no service" % (number + 1))
            continue
        if key_indent is None:
            key_indent = indent
        if indent == key_indent:
            last_key = None
            port_map = None
            port_map_indent = None
            if stripped.startswith("<<:"):
                last_key = "<<"
                continue
            match = _KEY_RE.match(line)
            if match is None:
                problems.append("line %d: cannot read a service key" % (number + 1))
                continue
            key = match.group("key")
            rest = match.group("rest")
            last_key = key
            if key == "image":
                service["image"] = _scalar(rest)
            elif key == "restart":
                service["restart"] = _scalar(rest)
            elif key == "healthcheck":
                service["healthcheck"] = True
            elif key == "ports":
                inline = _clean(rest).strip()
                if inline:
                    service["ports"].extend(_flow_sequence(inline, problems, number + 1))
            continue
        if last_key != "ports":
            continue
        if port_map is not None and indent > port_map_indent:
            match = _KEY_RE.match(line)
            if match is not None:
                port_map[match.group("key")] = _scalar(match.group("rest"))
            continue
        if stripped.startswith("- "):
            content = stripped[2:].strip()
            match = _KEY_RE.match(content)
            if match is not None and match.group("key") in PORT_FIELDS:
                port_map = {match.group("key"): _scalar(match.group("rest"))}
                port_map_indent = indent
                service["ports"].append(port_map)
            else:
                port_map = None
                port_map_indent = None
                service["ports"].append(_scalar(content))
            continue
        problems.append("line %d: cannot read a port item" % (number + 1))
    return services, problems


def _image_problem(image):
    if not image:
        return "no image"
    if "@sha256:" in image:
        return None
    name, separator, tag = image.rpartition(":")
    if not separator or "/" in tag:
        return "image %r has no tag" % image
    if tag == "latest":
        return "image %r uses the latest tag" % image
    # A local image demleme/*:dev has the fixed tag dev.
    return None


def _port_problem(entry):
    if isinstance(entry, dict):
        host_ip = (entry.get("host_ip") or "").strip().strip("\"'")
        if host_ip == LOOPBACK:
            return None
        return "published port %r has no host_ip 127.0.0.1" % (entry,)
    text = (entry or "").strip()
    if len(text) >= 2 and text[0] == text[-1] and text[0] in "\"'":
        text = text[1:-1]
    if not text:
        return "empty port entry"
    if text.startswith("{"):
        fields = _flow_mapping(text)
        host_ip = (fields.get("host_ip") or "").strip().strip("\"'")
        if host_ip == LOOPBACK:
            return None
        return "published port %r has no host_ip 127.0.0.1" % text
    if text.startswith(LOOPBACK + ":"):
        return None
    return "published port %r is not bound to 127.0.0.1" % text


def _is_one_shot(service):
    if service["name"] in ONE_SHOT_NAMES:
        return True
    restart = (service["restart"] or "").strip().lower()
    return restart == ONE_SHOT_RESTART


def lint_text(text):
    """Return the problems of the compose text. An empty list means valid."""
    services, problems = parse_services(text)
    if not services and not problems:
        problems.append("compose file has no service")
    seen = set()
    for service in services:
        name = service["name"]
        if name in seen:
            problems.append("service %r is repeated" % name)
        seen.add(name)
        problem = _image_problem(service["image"])
        if problem:
            problems.append("service %r: %s" % (name, problem))
        for entry in service["ports"]:
            problem = _port_problem(entry)
            if problem:
                problems.append("service %r: %s" % (name, problem))
        if not _is_one_shot(service) and not service["healthcheck"]:
            problems.append("service %r: no healthcheck" % name)
    return problems


def lint_file(path):
    try:
        text = Path(path).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError) as error:
        return ["cannot read %s: %s" % (path, error)]
    return lint_text(text)


def main(argv=None):
    arguments = list(sys.argv[1:] if argv is None else argv)
    path = arguments[0] if arguments else DEFAULT_FILE
    problems = lint_file(path)
    for problem in problems:
        print(problem)
    if problems:
        print("%s: %d problem(s)" % (path, len(problems)))
        return 1
    print("%s: no problem" % path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
