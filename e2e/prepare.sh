#!/usr/bin/env bash
# Per-run setup for the Maestro flows: DB back to seed + a test screenshot in the emulator gallery.
set -euo pipefail
cd "$(dirname "$0")/.."
./e2e/reset.sh
proof=e2e/fixtures/payment-proof.png
adb push "$proof" /sdcard/Pictures/payment-proof.png >/dev/null
adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/payment-proof.png >/dev/null
