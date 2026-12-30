#!/usr/bin/env bash
# Installs the Linux Cloud Agent base. Safe to run twice.
# Rust matches sunucu/rust-toolchain.toml. Docker matches the official apt packages.
set -euo pipefail

cd /tmp

RUST_VERSION="1.97.0"
DOCKER_GPG_FINGERPRINT="9DC858229FC7DD38854AE2D88D81803C0EBFCD88"
DOCKER_CE_VERSION="5:29.9.3-1~ubuntu.24.04~noble"
DOCKER_CE_CLI_VERSION="5:29.9.3-1~ubuntu.24.04~noble"
CONTAINERD_VERSION="2.4.3-1~ubuntu.24.04~noble"
BUILDX_VERSION="0.39.1-1~ubuntu.24.04~noble"
COMPOSE_VERSION="5.8.1-1~ubuntu.24.04~noble"
IPTABLES_VERSION="1.8.10-3ubuntu2"
FUSE_OVERLAYFS_VERSION="1.13-1"
UIDMAP_VERSION="1:4.13+dfsg1-4ubuntu3.4"

if ! command -v rustup >/dev/null; then
  echo "rustup is not on PATH" >&2
  exit 1
fi

export RUSTUP_IO_THREADS=1
rustup set auto-self-update disable
rustup toolchain install "$RUST_VERSION" --component rustfmt --component clippy --profile minimal
rustup component add rustfmt clippy --toolchain "$RUST_VERSION"

workdir="$(mktemp -d /tmp/gristora-linux-base.XXXXXX)"
trap 'rm -rf "$workdir"' EXIT

curl -fsSL "https://download.docker.com/linux/ubuntu/gpg" -o "$workdir/docker.gpg.asc"
fingerprint="$(gpg --show-keys --with-colons "$workdir/docker.gpg.asc" | awk -F: '/^fpr:/{print $10; exit}')"
if [ "$fingerprint" != "$DOCKER_GPG_FINGERPRINT" ]; then
  echo "Docker apt key fingerprint mismatch" >&2
  echo "expected $DOCKER_GPG_FINGERPRINT" >&2
  echo "actual   $fingerprint" >&2
  exit 1
fi

sudo install -m 0755 -d /etc/apt/keyrings
gpg --dearmor --yes -o "$workdir/docker.gpg" "$workdir/docker.gpg.asc"
sudo install -m 0644 "$workdir/docker.gpg" /etc/apt/keyrings/docker.gpg

. /etc/os-release
echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null

sudo apt-get update
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
  -o Dpkg::Options::=--force-confdef \
  -o Dpkg::Options::=--force-confold \
  "iptables=${IPTABLES_VERSION}" \
  "fuse-overlayfs=${FUSE_OVERLAYFS_VERSION}" \
  "uidmap=${UIDMAP_VERSION}" \
  "docker-ce=${DOCKER_CE_VERSION}" \
  "docker-ce-cli=${DOCKER_CE_CLI_VERSION}" \
  "containerd.io=${CONTAINERD_VERSION}" \
  "docker-buildx-plugin=${BUILDX_VERSION}" \
  "docker-compose-plugin=${COMPOSE_VERSION}"
sudo rm -rf /var/lib/apt/lists/*

sudo mkdir -p /etc/docker
printf '%s\n' '{' '  "storage-driver": "fuse-overlayfs"' '}' | sudo tee /etc/docker/daemon.json >/dev/null

if [ -x /usr/sbin/iptables-legacy ]; then
  sudo update-alternatives --set iptables /usr/sbin/iptables-legacy
fi
if [ -x /usr/sbin/ip6tables-legacy ]; then
  sudo update-alternatives --set ip6tables /usr/sbin/ip6tables-legacy
fi

sudo groupadd -f docker
sudo usermod -aG docker ubuntu

rustc +"${RUST_VERSION}" --version
cargo +"${RUST_VERSION}" --version
docker --version
docker compose version
