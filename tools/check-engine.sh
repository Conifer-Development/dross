#!/usr/bin/env bash
# Tests and lints the engine, then builds build/dross.wasm. Needs Blood 0.0.23, clang and wasm-ld.
set -euo pipefail
cd "$(dirname "$0")/../engine"
export PATH="$HOME/.blood/bin:$PATH"
mkdir -p ../build
blood check
blood test
blood lint
blood build dross --target wasm32-unknown-unknown --emit cdylib -o ../build/dross.wasm
ls -l ../build/dross.wasm
