#!/usr/bin/env bash
set -euo pipefail

if ! command -v wasm-pack >/dev/null 2>&1; then
    echo "wasm-pack is required. Install it via 'cargo install wasm-pack'" >&2
    exit 1
fi

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
OUTPUT_DIR="$SCRIPT_DIR/../static/wasm"

wasm-pack build "$SCRIPT_DIR" --target web --release --out-dir "$OUTPUT_DIR" --no-pack

echo "WASM artifacts exported to $OUTPUT_DIR"
