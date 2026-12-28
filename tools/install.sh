#!/bin/sh
# Installs or updates Dross in Google Chrome and Chromium on Linux with no clicks.
#   ./install.sh            install or update
#   ./install.sh --remove   take it out again
# The browser reads these folders when it starts, so restart it afterwards.
set -eu

case "${1:-}" in "" | --remove) ;; *) echo "Usage: $0 [--remove]" >&2; exit 2 ;; esac
[ "$(id -u)" = 0 ] || exec sudo sh "$0" "$@"

here=$(cd "$(dirname "$0")" && pwd)
files=/usr/share/dross
chrome=/usr/share/google-chrome/extensions
chromium=/usr/share/chromium/extensions

# Takes out what this script put in and nothing else.
clear_out() {
  for folder in "$chrome" "$chromium"; do
    for entry in "$folder"/*.json; do
      if [ -f "$entry" ] && grep -qF "\"$files/dross.crx\"" "$entry"; then rm -f "$entry"; fi
    done
  done
}

if [ "${1:-}" = --remove ]; then
  clear_out
  rm -f "$files/dross.crx"
  rmdir "$files" 2>/dev/null || true
  echo "Dross is removed. Restart your browser to finish."
  exit
fi

# Look at everything first, so that a broken download leaves an installed copy as it was.
set -- "$here"/*.json
if [ $# != 1 ] || ! (cd "$here" && sha256sum --check --status --strict SHA256SUMS) 2>/dev/null; then
  echo "This folder is not a complete Dross package. Unpack the download again, or run 'npm run pack' and then dist/linux/install.sh." >&2
  exit 1
fi
listing=$1

has() { command -v "$1" >/dev/null 2>&1; }
found=
if [ -x /opt/google/chrome/chrome ] || has google-chrome-stable; then found="$found Google-Chrome"; fi
if has chromium || has chromium-browser || [ -x /usr/lib/chromium/chromium ]; then found="$found Chromium"; fi
[ -n "$found" ] || { echo "Found neither Google Chrome nor Chromium." >&2; exit 1; }

folder_of() { case $1 in Google-Chrome) echo "$chrome" ;; *) echo "$chromium" ;; esac; }

# Everything is written beside its place first. Only moves are left after that, so a full disk can't break an installed copy.
install -d -m 755 "$files"
install -m 644 "$here/dross.crx" "$files/dross.crx.new"
for browser in $found; do
  install -d -m 755 "$(folder_of "$browser")"
  install -m 644 "$listing" "$(folder_of "$browser")/dross.new"
done
mv -f "$files/dross.crx.new" "$files/dross.crx"
clear_out
for browser in $found; do mv -f "$(folder_of "$browser")/dross.new" "$(folder_of "$browser")/${listing##*/}"; done
echo "Dross is ready for:$found. Restart the browser to start it."
