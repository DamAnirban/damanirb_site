#!/usr/bin/env bash
# Build the Icarus Verilog WebAssembly simulator and copy it into the site.
#   ./build.sh            full build (Docker), test, copy to public/practice/sim/
# Bump SIM_VERSION when the built files change, so browsers and the
# Service Worker pick up the new files. Then update SIM_VERSION in
# public/practice/sim/sim.js and public/practice/sw.js to match.
set -euo pipefail
SIM_VERSION=v1
HERE=$(cd "$(dirname "$0")" && pwd)
DEST=$HERE/../public/practice/sim/bin
IMAGE=anirban-iverilog-wasm:emsdk-6.0.6

docker build -t "$IMAGE" "$HERE"
docker run --rm -v "$HERE":/src -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" \
  "$IMAGE" bash /src/build-in-container.sh

node "$HERE/test/counter-test.mjs" "$HERE/out"

mkdir -p "$DEST"
for m in ivlpp ivl vvp; do
  cp "$HERE/out/$m.mjs"  "$DEST/$m-$SIM_VERSION.mjs"
  cp "$HERE/out/$m.wasm" "$DEST/$m-$SIM_VERSION.wasm"
done
cp "$HERE/out/BUILD-INFO.txt" "$DEST/BUILD-INFO-$SIM_VERSION.txt"
# Raw sizes, so the page can show download progress even when the server
# compresses the files (then Content-Length is the compressed size).
( cd "$DEST" && SIM_VERSION=$SIM_VERSION node -e '
const fs = require("fs"), v = process.env.SIM_VERSION, files = {};
for (const n of ["ivlpp", "ivl", "vvp"]) for (const e of ["wasm", "mjs"]) {
  const f = `${n}-${v}.${e}`; files[f] = fs.statSync(f).size;
}
fs.writeFileSync(`manifest-${v}.json`, JSON.stringify({ version: v, files }, null, 2) + "\n");' )

echo; echo "Sizes (raw / brotli -q11):"
for f in "$DEST"/*-"$SIM_VERSION".{wasm,mjs}; do
  printf '%-22s %9d  %9d\n' "$(basename "$f")" "$(stat -c%s "$f")" \
    "$(docker run --rm -i "$IMAGE" brotli -c -q 11 < "$f" | wc -c)"
done
