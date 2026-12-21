#!/usr/bin/env bash
# Runs inside the Docker image. Clones the pinned Icarus commit, applies the
# WASM port patch and builds ivlpp/ivl/vvp to WebAssembly into /src/out.
set -euo pipefail

IVL_REPO=https://github.com/steveicarus/iverilog
# Upstream master, 2026-08-10. The port patch applies cleanly here
# (it conflicts on the v13_0 tag).
IVL_COMMIT=1d2aa1b6fa0add7723c99d624a9df01d3dec9282
SRC=/src
WORK=$SRC/work
OUT=$SRC/out

emcc --version | head -n1
mkdir -p "$WORK" "$OUT"
cd "$WORK"
[ -d iverilog ] || git clone -q "$IVL_REPO" iverilog
cd iverilog
git checkout -q -f "$IVL_COMMIT"
git clean -qfdx
git apply "$SRC/patches/iverilog-wasm-port.patch"
# The port targets Node only; build for browser, Web Worker and Node.
grep -rl --include=Makefile.in -e '-sENVIRONMENT=node' . | xargs sed -i 's/-sENVIRONMENT=node/-sENVIRONMENT=web,worker,node/'

autoconf --force
mkdir -p build && cd build
STRIP=emstrip emconfigure ../configure --enable-wasm \
  --host=wasm32-unknown-emscripten --build="$(sh ../config.guess)" >/dev/null
printf '#define VERSION_TAG "%s"\n' "$IVL_COMMIT" > version_tag.h
emmake make -j"$(nproc)" wasm-runtime WASM_MODE=release >/dev/null

install -m 0644 ivlpp/ivlpp.mjs ivlpp/ivlpp.wasm ivl.mjs ivl.wasm vvp/vvp.mjs vvp/vvp.wasm "$OUT/"
cat > "$OUT/BUILD-INFO.txt" <<INFO
icarus_repo=$IVL_REPO
icarus_commit=$IVL_COMMIT
emscripten=$(emcc --version | head -n1)
patch_sha256=$(sha256sum "$SRC/patches/iverilog-wasm-port.patch" | cut -d' ' -f1)
built=$(date -u +%Y-%m-%dT%H:%M:%SZ)
INFO
chown -R "${HOST_UID:-0}:${HOST_GID:-0}" "$OUT" "$WORK"
