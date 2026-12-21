# Reproducible toolchain for building Icarus Verilog to WebAssembly.
# emscripten/emsdk:6.0.6 is the official Emscripten image (Debian-based).
FROM emscripten/emsdk:6.0.6
RUN apt-get update \
 && apt-get install -y --no-install-recommends autoconf gperf bison flex make g++ git brotli \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /src
