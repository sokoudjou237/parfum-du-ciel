#!/usr/bin/env bash
set -euo pipefail

# Configure 4 GiB swap and low swappiness for Hetzner CX23 (4 GiB RAM + Coolify v4.7)
SWAP_FILE="${SWAP_FILE:-/swapfile}"
SWAP_SIZE="${SWAP_SIZE:-4G}"
SYSCTL_CONF="/etc/sysctl.d/99-parfum-du-ciel.conf"

if [ "$(id -u)" -ne 0 ]; then
  echo "[swap] Run as root (sudo)." >&2
  exit 1
fi

if swapon --show=NAME --noheadings | grep -qx "${SWAP_FILE}"; then
  echo "[swap] ${SWAP_FILE} already active."
else
  if [ ! -f "${SWAP_FILE}" ]; then
    fallocate -l "${SWAP_SIZE}" "${SWAP_FILE}"
    chmod 600 "${SWAP_FILE}"
    mkswap "${SWAP_FILE}"
  fi
  swapon "${SWAP_FILE}"
  echo "[swap] Activated ${SWAP_FILE} (${SWAP_SIZE})."
fi

if ! grep -q "^${SWAP_FILE}[[:space:]]" /etc/fstab; then
  echo "${SWAP_FILE} none swap sw 0 0" >> /etc/fstab
fi

printf "vm.swappiness=10\n" > "${SYSCTL_CONF}"
sysctl -p "${SYSCTL_CONF}" >/dev/null
echo "[swap] vm.swappiness set to 10."
