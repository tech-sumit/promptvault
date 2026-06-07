#!/usr/bin/env bash
# Regenerate all Chrome Web Store listing graphics (promo, marquee, 4 screenshots)
# from the HTML templates, via headless Chrome. Run from anywhere:
#   bash apps/extension/store-assets/render.sh
# Override the browser with CHROME=/path/to/chrome if needed.
set -uo pipefail
cd "$(dirname "$0")/.."   # -> apps/extension

CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
if [ ! -x "$CHROME" ]; then echo "Chrome not found at: $CHROME (set CHROME=...)"; exit 1; fi

node store-assets/gen.mjs

shoot() {
  local name="$1" w="$2" h="$3"
  local dir; dir="$(mktemp -d)"
  "$CHROME" --headless=old --no-sandbox --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=1 --no-first-run --user-data-dir="$dir" \
    --window-size="$w,$h" --virtual-time-budget=2500 \
    --screenshot="store-assets/$name.png" "file://$PWD/store-assets/html/$name.html" >/dev/null 2>&1 &
  local pid=$!
  ( sleep 20; kill -9 "$pid" 2>/dev/null ) & local wd=$!
  wait "$pid" 2>/dev/null
  kill -9 "$wd" 2>/dev/null
  rm -rf "$dir"
  if [ -s "store-assets/$name.png" ]; then echo "  ✓ $name.png (${w}x${h})"; else echo "  ✗ $name.png FAILED"; fi
}

echo "rendering store graphics…"
shoot promo-440x280 440 280
shoot marquee-1400x560 1400 560
shoot screenshot-1-1280x800 1280 800
shoot screenshot-2-1280x800 1280 800
shoot screenshot-3-1280x800 1280 800
shoot screenshot-4-1280x800 1280 800
echo "done → apps/extension/store-assets/*.png"
