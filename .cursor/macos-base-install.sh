#!/usr/bin/env bash
# Pins the iOS command-line tools for the macOS Cloud Agent image.
# Versions and SHA-256 values match the GitHub release assets dated 2026-12-28.
set -euo pipefail

cd /tmp

XCODEGEN_VERSION="2.49.1"
XCODEGEN_SHA256="85a9fc411a8d0c1679093b9cd56f6cc4d6b360758eb8a0819cc730e10730f63b"
SWIFTLINT_VERSION="0.65.1"
SWIFTLINT_SHA256="c1e429b0599cf1b516f369a2d9ec04eaf0e436f3c12b637df8851fa52ff694d0"
SWIFTFORMAT_VERSION="0.64.8"
SWIFTFORMAT_SHA256="0e72c4bbd35c795723fcb1d9baf672eecac1a9569fed1bd8afc2f79f0c0ce67b"

workdir="$(mktemp -d /tmp/gristora-ios-tools.XXXXXX)"
trap 'rm -rf "$workdir"' EXIT

download() {
  url="$1"
  dest="$2"
  expected="$3"
  curl -fsSL "$url" -o "$dest"
  actual="$(shasum -a 256 "$dest" | awk '{print $1}')"
  if [ "$actual" != "$expected" ]; then
    echo "SHA-256 mismatch for $dest" >&2
    echo "expected $expected" >&2
    echo "actual   $actual" >&2
    exit 1
  fi
}

download \
  "https://github.com/yonaskolb/XcodeGen/releases/download/${XCODEGEN_VERSION}/xcodegen.zip" \
  "$workdir/xcodegen.zip" \
  "$XCODEGEN_SHA256"
download \
  "https://github.com/realm/SwiftLint/releases/download/${SWIFTLINT_VERSION}/portable_swiftlint.zip" \
  "$workdir/swiftlint.zip" \
  "$SWIFTLINT_SHA256"
download \
  "https://github.com/swiftformat/SwiftFormat/releases/download/${SWIFTFORMAT_VERSION}/swiftformat.zip" \
  "$workdir/swiftformat.zip" \
  "$SWIFTFORMAT_SHA256"

unzip -qo "$workdir/xcodegen.zip" -d "$workdir/xcodegen"
unzip -qo "$workdir/swiftlint.zip" -d "$workdir/swiftlint"
unzip -qo "$workdir/swiftformat.zip" -d "$workdir/swiftformat"

sudo mkdir -p /usr/local/bin /usr/local/share
sudo rm -rf /usr/local/share/xcodegen
sudo cp -R "$workdir/xcodegen/xcodegen/share/xcodegen" /usr/local/share/xcodegen
sudo install -m 755 "$workdir/xcodegen/xcodegen/bin/xcodegen" /usr/local/bin/xcodegen
sudo install -m 755 "$workdir/swiftlint/swiftlint" /usr/local/bin/swiftlint
sudo install -m 755 "$workdir/swiftformat/swiftformat" /usr/local/bin/swiftformat

xcodegen --version
swiftlint version
swiftformat --version
