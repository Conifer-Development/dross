#!/usr/bin/env bash
# Builds the Blood scorer to WebAssembly and loads it in Chromium and Firefox extensions.
# Needs Blood 0.0.23, clang, wasm-ld, node, zip and curl. Run it in a sandbox.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"

npm install --no-save --silent playwright selenium-webdriver geckodriver &
[ -x firefox/firefox ] || curl -fsSL "https://download.mozilla.org/?product=firefox-latest-ssl&os=linux64&lang=en-US" | tar xJ &
(cd engine && blood test && blood build dross --target wasm32-unknown-unknown --emit cdylib -o ../dross.wasm) &
for job in $(jobs -p); do wait "$job"; done

npx playwright install chromium >/dev/null
npx geckodriver --version >/dev/null
ls -l dross.wasm
node package.js
(cd out/firefox && zip -qr ../../ff.zip .)
timeout 60 node browsers.js
