#!/bin/sh
# Safe Official OpenWrt 25.12.7 Upgrader for JioRouter AX6000 (JIDU6J01 / 6201 / 6401 / 6601 / 6701)
# Downloads directly from OpenWrt's official release portal, verifies SHA-256,
# protects custom scripts in /etc/sysupgrade.conf, validates via sysupgrade -T,
# and lets you upgrade without modifying any network/VPN defaults.
set -eu

VERSION="25.12.7"
IMAGE_NAME="openwrt-25.12.7-mediatek-filogic-jiorouter_ax6000-jidu6j01-squashfs-sysupgrade.bin"
OFFICIAL_URL="https://downloads.openwrt.org/releases/25.12.7/targets/mediatek/filogic/${IMAGE_NAME}"
EXPECTED_SHA256="c2792d7071bfc94512d43771676e73b42f4522c6a03de70ed05c8db44e288ddb"

echo "=== Checking hardware board compatibility ==="
BOARD="$(ubus call system board 2>/dev/null | jsonfilter -e '@.board_name' || true)"
if [ "$BOARD" != "jiorouter,ax6000-jidu6j01" ]; then
  echo "ERROR: Unsupported board '$BOARD' (expected jiorouter,ax6000-jidu6j01)." >&2
  exit 1
fi

echo "=== Saving pre-upgrade configuration backup ==="
BACKUP="/tmp/pre-${VERSION}-backup.tar.gz"
[ -d /opt/scripts ] && { grep -qxF '/opt/scripts' /etc/sysupgrade.conf || echo '/opt/scripts' >> /etc/sysupgrade.conf; }
[ -f /etc/hotplug.d/net/99-aql-limit ] && { grep -qxF '/etc/hotplug.d/net/99-aql-limit' /etc/sysupgrade.conf || echo '/etc/hotplug.d/net/99-aql-limit' >> /etc/sysupgrade.conf; }
[ -f /etc/config/carbon_edge ] && { grep -qxF '/etc/config/carbon_edge' /etc/sysupgrade.conf || echo '/etc/config/carbon_edge' >> /etc/sysupgrade.conf; }
sysupgrade -b "$BACKUP"
echo "Backup saved at: $BACKUP (copy to your PC via scp before flashing!)"

echo "=== Downloading official OpenWrt $VERSION sysupgrade image ==="
OUT="/tmp/sysupgrade-${VERSION}.bin"
if command -v curl >/dev/null 2>&1; then
  curl -fL -o "$OUT" "$OFFICIAL_URL"
else
  uclient-fetch -O "$OUT" "$OFFICIAL_URL"
fi

echo "=== Verifying SHA-256 checksum ==="
ACTUAL_SHA256="$(sha256sum "$OUT" | awk '{print $1}')"
if [ "$ACTUAL_SHA256" != "$EXPECTED_SHA256" ]; then
  rm -f "$OUT"
  echo "ERROR: SHA-256 mismatch! Expected $EXPECTED_SHA256, got $ACTUAL_SHA256" >&2
  exit 1
fi
echo "SHA-256 OK: $ACTUAL_SHA256"

echo "=== Validating sysupgrade image integrity ==="
sysupgrade -T "$OUT"

echo ""
echo "Ready! To flash cleanly (preserving configs), run:"
echo "  sysupgrade -v $OUT"
echo ""
echo "Tip: Prefer 1-click Attended Sysupgrade (preserves extra packages automatically)? Run:"
echo "  apk update && apk add luci-app-attendedsysupgrade owut"
