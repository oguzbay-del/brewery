#!/usr/bin/env python3
"""Linux-side checks for the iOS skeleton (no Xcode needed).

Usage: python3 -I ios/scripts/validate.py
"""
import json
import re
import subprocess
import sys
from pathlib import Path

IOS = Path(__file__).resolve().parents[1]
errors = []


def err(msg):
    errors.append(msg)


def check_project_yml():
    path = IOS / "project.yml"
    if not path.exists():
        return err("project.yml missing")
    text = path.read_text(encoding="utf-8")
    if "\t" in text:
        err("project.yml contains tab characters")
    try:
        import yaml  # optional
    except ImportError:
        yaml = None
    if yaml:
        try:
            doc = yaml.safe_load(text)
        except yaml.YAMLError as e:
            return err(f"project.yml is not valid YAML: {e}")
        if not isinstance(doc, dict):
            return err("project.yml top level is not a mapping")
        targets = doc.get("targets", {})
        for t in ("Demleme", "DemlemeTests", "DemlemeUITests"):
            if t not in targets:
                err(f"project.yml missing target {t}")
    else:
        for needle in ("name:", "targets:", "  Demleme:", "  DemlemeTests:", "  DemlemeUITests:"):
            if needle not in text:
                err(f"project.yml missing {needle!r} (simple check; PyYAML not installed)")


def check_api_client():
    api = IOS / "Demleme/API"
    for name in ("openapi-generator-config.yaml", "APIClient.swift", "APIError.swift"):
        if not (api / name).is_file():
            err(f"Demleme/API/{name} missing")
    spec = api / "openapi.json"
    if not spec.is_file():
        err("Demleme/API/openapi.json missing or a broken symlink")
    else:
        try:
            json.loads(spec.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            err(f"Demleme/API/openapi.json: invalid JSON: {e}")
    text = (IOS / "project.yml").read_text(encoding="utf-8")
    for pkg in ("swift-openapi-generator", "swift-openapi-runtime", "swift-openapi-urlsession"):
        if pkg not in text:
            err(f"project.yml missing package {pkg}")
    if "exactVersion" not in text:
        err("project.yml packages must use exactVersion")


def check_colorsets():
    sets = sorted((IOS / "Demleme/Resources/Assets.xcassets/Colors").glob("*.colorset/Contents.json"))
    if not sets:
        return err("no colorsets found")
    for p in sets:
        rel = p.relative_to(IOS)
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
        except json.JSONDecodeError as e:
            err(f"{rel}: invalid JSON: {e}")
            continue
        colors = d.get("colors")
        if not colors or not isinstance(colors, list):
            err(f"{rel}: missing colors")
            continue
        if d.get("info", {}).get("version") != 1:
            err(f"{rel}: missing info.version")
        for c in colors:
            comps = c.get("color", {}).get("components", {})
            if c.get("color", {}).get("color-space") != "srgb" or set(comps) != {"red", "green", "blue", "alpha"}:
                err(f"{rel}: bad color entry")
                continue
            for k, v in comps.items():
                if not 0.0 <= float(v) <= 1.0:
                    err(f"{rel}: component {k} out of range")
        if not any("appearances" not in c for c in colors):
            err(f"{rel}: no default (light) entry")
        if not any(a.get("value") == "dark" for c in colors for a in c.get("appearances", [])):
            err(f"{rel}: no dark entry")


def check_brand():
    text = (IOS / "project.yml").read_text(encoding="utf-8")
    if "INFOPLIST_KEY_CFBundleDisplayName: GRISTORA" not in text:
        err("project.yml: display name must be GRISTORA")
    assets = IOS / "Demleme/Resources/Assets.xcassets"
    try:
        icon = json.loads((assets / "AppIcon.appiconset/Contents.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        return err(f"AppIcon Contents.json: {e}")
    values = {a["value"] for i in icon.get("images", []) for a in i.get("appearances", [])}
    if not {"dark", "tinted"} <= values:
        err("AppIcon needs a dark and a tinted variant")
    for image in icon.get("images", []):
        if not (assets / "AppIcon.appiconset" / image.get("filename", "")).is_file():
            err(f"AppIcon file missing: {image.get('filename')}")
    if not (assets / "LaunchSymbol.imageset/Contents.json").is_file():
        err("LaunchSymbol.imageset missing")
    if "UILaunchScreen" not in (IOS / "Demleme/Info.plist").read_text(encoding="utf-8"):
        err("Info.plist: UILaunchScreen missing")


def check_generator():
    r = subprocess.run(
        [sys.executable, "-I", str(IOS / "scripts/gen_colors.py"), "--check"],
        capture_output=True, text=True,
    )
    if r.returncode != 0:
        err("gen_colors.py --check failed: " + (r.stderr or r.stdout).strip())


# --- Catalog key check ----------------------------------------------------
#
# Swift code reads user text from sozlesme/katalog/katalog.json with literal
# keys: UiText.text("nav.home") and titleKey: "containers.title" (or
# titleKey = "..."). This check confirms that every literal key exists in the
# `ui` map of the `tr` and `en` locale blocks. The generated Katalog.swift keeps
# UI text in separate dictionaries (trUi / enUi) apart from field labels, unit
# names and error text, so only the `ui` map is a UI key source.
#
# The check is small and standard-library only. Limitations:
# - It does not parse Swift. A match inside a string literal is not ignored.
# - Dynamic strings such as UiText.text("nav.\(tab)") are skipped.
# - Comments are removed first, so a key in a // or /* */ comment is ignored.
#   Nested block comments and raw (#"...") or multiline (""") literals are not
#   understood; such a literal is treated as an ordinary string.
# - Only literal keys are checked. A computed key (a variable) cannot be checked
#   on Linux without running the app.

# The map that holds UI text in each locale of the catalog.
CATALOG_UI_SECTION = "ui"

# UiText.text("key") or UiText.text("key", other arguments)
_UITEXT_RE = re.compile(r'UiText\.text\(\s*"((?:[^"\\]|\\.)*)"\s*[,)]')

# titleKey: "key" or titleKey = "key"
_TITLEKEY_RE = re.compile(r'titleKey\s*[:=]\s*"((?:[^"\\]|\\.)*)"')


def strip_swift_comments(source):
    """Replace Swift comments with spaces, keeping newlines and strings.

    Newlines are kept so that line numbers do not change. String contents are
    kept, so a // or /* inside a literal is not treated as a comment.
    """
    out = []
    index = 0
    length = len(source)
    while index < length:
        pair = source[index:index + 2]
        if pair == "//":
            while index < length and source[index] != "\n":
                out.append(" ")
                index += 1
            continue
        if pair == "/*":
            index += 2
            out.append("  ")
            while index < length and source[index:index + 2] != "*/":
                out.append("\n" if source[index] == "\n" else " ")
                index += 1
            if index < length:
                out.append("  ")
                index += 2
            continue
        char = source[index]
        if char == '"':
            if source[index:index + 3] == '"""':
                out.append('"""')
                index += 3
                while index < length and source[index:index + 3] != '"""':
                    out.append(source[index])
                    index += 1
                if index < length:
                    out.append('"""')
                    index += 3
                continue
            out.append('"')
            index += 1
            while index < length:
                inner = source[index]
                if inner == "\\":
                    out.append(inner)
                    index += 1
                    if index < length:
                        out.append(source[index])
                        index += 1
                    continue
                out.append(inner)
                index += 1
                if inner == '"':
                    break
            continue
        out.append(char)
        index += 1
    return "".join(out)


def scan_catalog_refs(source):
    """Return sorted (line, key) pairs for literal catalog keys in *source*.

    Line numbers are 1-based and point at the match in the original text.
    Interpolated (dynamic) string literals and empty keys are skipped.
    """
    stripped = strip_swift_comments(source)
    refs = []
    for pattern in (_UITEXT_RE, _TITLEKEY_RE):
        for match in pattern.finditer(stripped):
            key = match.group(1)
            if not key or "\\(" in key:
                continue
            line = stripped.count("\n", 0, match.start()) + 1
            refs.append((line, key))
    refs.sort()
    return refs


def catalog_locale_keys(catalog, locale):
    """Return the literal UI catalog keys that hold a string in *locale*."""
    texts = catalog.get("texts")
    if not isinstance(texts, dict):
        return set()
    block = texts.get(locale)
    if not isinstance(block, dict):
        return set()
    values = block.get(CATALOG_UI_SECTION)
    if not isinstance(values, dict):
        return set()
    return {name for name, value in values.items() if isinstance(value, str)}


def catalog_ref_errors(refs, catalog, relpath):
    """Return one error message for each key that a locale is missing."""
    by_locale = {locale: catalog_locale_keys(catalog, locale) for locale in ("tr", "en")}
    messages = []
    for line, key in refs:
        for locale in ("tr", "en"):
            if key not in by_locale[locale]:
                messages.append(
                    f"{relpath}:{line}: catalog key {key!r} is missing in locale {locale!r}"
                )
    return messages


def check_catalog_keys():
    catalog_path = IOS.parent / "sozlesme" / "katalog" / "katalog.json"
    try:
        catalog = json.loads(catalog_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        err(f"catalog key check: {catalog_path.name}: {exc}")
        return
    if not isinstance(catalog, dict):
        err("catalog key check: catalog.json top level is not an object")
        return
    source_root = IOS / "Demleme"
    if not source_root.is_dir():
        err("catalog key check: ios/Demleme directory missing")
        return
    for path in sorted(source_root.rglob("*.swift")):
        relpath = path.relative_to(IOS)
        try:
            source = path.read_text(encoding="utf-8")
        except OSError as exc:
            err(f"catalog key check: {relpath}: cannot read: {exc}")
            continue
        errors.extend(catalog_ref_errors(scan_catalog_refs(source), catalog, str(relpath)))


# --- iPad state texts -------------------------------------------------------
#
# IPadText.state("key") reads its own table, not the text catalog. A literal key that is not in
# the table shows the neutral word on screen.

_IPAD_STATE_RE = re.compile(r'IPadText\s*\.\s*state\(\s*"([^"\\]+)"')
_IPAD_STATE_KEY_RE = re.compile(r'^\s*"([^"]+)":', re.M)


def missing_ipad_state_keys(table_source, source):
    """Return the literal keys that the source uses and the table does not have."""
    have = set(_IPAD_STATE_KEY_RE.findall(table_source))
    return sorted(set(_IPAD_STATE_RE.findall(source)) - have)


def check_ipad_state_texts():
    source_root = IOS / "Demleme"
    table = source_root / "Screens" / "E01E10" / "IPadStateTexts.swift"
    try:
        table_source = table.read_text(encoding="utf-8")
    except OSError as exc:
        err(f"iPad state text check: {table.name}: {exc}")
        return
    for path in sorted(source_root.rglob("*.swift")):
        relpath = path.relative_to(IOS)
        for key in missing_ipad_state_keys(table_source, path.read_text(encoding="utf-8")):
            err(f"{relpath}: IPadText.state key {key!r} is not in IPadStateTexts.swift")


# --- App Intents texts -----------------------------------------------------
#
# App Intents reads its texts at build time from .strings files, not from UiText. This check
# keeps those files equal to the text catalog.

SHORTCUT_TITLES = ("shortcut.scan_title", "shortcut.scan_description")
SHORTCUT_PHRASES = ("shortcut.phrase_scan_keg", "shortcut.phrase_open_scan")


def read_strings(path):
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        err(f"{path.relative_to(IOS)}: {exc}")
        return {}
    return dict(re.findall(r'^"(.+)" = "(.*)";$', text, flags=re.MULTILINE))


def check_shortcut_strings():
    catalog = json.loads((IOS.parent / "sozlesme/katalog/katalog.json").read_text(encoding="utf-8"))

    def phrase(locale, key):
        return catalog["texts"][locale]["ui"].get(key, "").replace("{app}", "${applicationName}")

    provider = (IOS / "Demleme/Shortcuts/ScanShortcuts.swift").read_text(encoding="utf-8")
    for key in SHORTCUT_PHRASES:
        if phrase("en", key).replace("${applicationName}", "\\(.applicationName)") not in provider:
            err(f"ScanShortcuts.swift: missing the English phrase of {key}")
    for locale in ("en", "tr"):
        ui = catalog["texts"][locale]["ui"]
        titles = {key: ui.get(key) for key in SHORTCUT_TITLES}
        if read_strings(IOS / f"DemlemeIntents/{locale}.lproj/Localizable.strings") != titles:
            err(f"DemlemeIntents/{locale}.lproj/Localizable.strings differs from the text catalog")
        phrases = {phrase("en", key): phrase(locale, key) for key in SHORTCUT_PHRASES}
        if read_strings(IOS / f"Demleme/Shortcuts/{locale}.lproj/AppShortcuts.strings") != phrases:
            err(f"Demleme/Shortcuts/{locale}.lproj/AppShortcuts.strings differs from the text catalog")


def main():
    check_project_yml()
    check_api_client()
    check_colorsets()
    check_brand()
    check_generator()
    check_catalog_keys()
    check_ipad_state_texts()
    check_shortcut_strings()
    if errors:
        print("\n".join(f"ERROR: {e}" for e in errors), file=sys.stderr)
        return 1
    print("OK: project.yml, colorsets and generated files are valid")
    return 0


if __name__ == "__main__":
    sys.exit(main())
