# Icarus Verilog → WebAssembly

Builds the in-browser Verilog simulator used by `/practice/`. Everything runs on the visitor's machine; there is no server.

## Pinned versions

| Item | Version |
| --- | --- |
| Icarus Verilog | <https://github.com/steveicarus/iverilog> commit `1d2aa1b6fa0add7723c99d624a9df01d3dec9282` (master, 2026-08-10) |
| Emscripten | 6.0.6, via the official Docker image `emscripten/emsdk:6.0.6` |
| Port patch | `patches/iverilog-wasm-port.patch`, SHA-256 `7ec42204beae0926d51a6ba2a9091a2b8a35d9cec9159f3d41d0e6d6bf3a109b` |

The build is reproducible: the 2026-12-21 build matched the SHA-256 hashes published by noslacklabs/engine-recipe (`expected.sha256`) byte for byte.

The latest Icarus stable tag is `v13_0`, but the port patch conflicts there. Moving to it (and to emsdk 7.x) is a later step.

## How it works

`iverilog` is only a driver: it runs `ivlpp` (preprocessor) and `ivl` (compiler) as subprocesses, and `ivl` and `vvp` load plugins with `dlopen`. None of that works in a browser. So:

- `ivlpp`, `ivl` and `vvp` are built as three separate WASM modules (`MODULARIZE`, `EXPORT_ES6`, `INVOKE_RUN=0`, `ALLOW_MEMORY_GROWTH`, the in-memory FS exported through `EXPORTED_RUNTIME_METHODS=callMain,FS`, max memory 2 GB, `-O3`, `ENVIRONMENT=web,worker,node`). No pthreads, so no COOP/COEP headers are needed.
- JavaScript runs the pipeline the driver would (`test/pipeline.mjs`): write sources into the in-memory FS, run `ivlpp -L` (keeps line info for error messages), feed its output to `ivl` with the same config file the driver writes (`-g2012`), then run the `.vvp` file in `vvp`.
- The `vvp.tgt` code generator is linked statically into `ivl`. The `system.vpi`, `v2005_math.vpi` and `v2009.vpi` modules are linked into `vvp` (and `ivl`, for compile-time checks), through a small lookup table (`wasm/builtin_vpi.cc` in the patch). `$display`, `$monitor`, `$finish`, `$time`, `$random`, `$dumpfile`/`$dumpvars` and math functions all work. `va_math.vpi` (Verilog-AMS) is not included.
- Build-time helpers (`draw_tt`, flex/bison output) run natively. The patch builds them with the host compiler (`BUILDCC`) and cross-compiles everything else.
- An Emscripten instance can run `main()` only once, so every run creates fresh instances from cached, already-compiled `WebAssembly.Module`s. That is cheap.

### Patches applied

`patches/iverilog-wasm-port.patch` is taken unchanged from [noslacklabs/engine-recipe](https://github.com/noslacklabs/engine-recipe). It is adapted from the `wasm` work in the GPL fork [AlexMercer12138/iverilog](https://github.com/AlexMercer12138/iverilog); credit for the original port is theirs. It adds `configure --enable-wasm` and a `make wasm-runtime` target, and makes `t-dll.cc` and the `vpi_modules.cc` files use the static target and VPI table under `__EMSCRIPTEN__`. `build-in-container.sh` then switches the target environment from `node` to `web,worker,node`.

## Rebuild

Needs Docker and Node 22+.

```bash
./build.sh
```

This builds the Docker image, clones the pinned Icarus commit into `work/`, applies the patch, builds into `out/`, runs the Node test, then copies the files to `../public/practice/sim/bin/` (with `manifest-v1.json`, their raw sizes) as `ivlpp-v1.mjs`, `ivlpp-v1.wasm`, and so on. Bump `SIM_VERSION` in `build.sh` whenever the files change, and set the same value in `public/practice/sim/sim.js` and `public/practice/sw.js`, so browsers and the Service Worker pick up the new files. It takes roughly 15–30 minutes on first run.

Test the built files on their own:

```bash
node test/counter-test.mjs out            # raw build output
node test/counter-test.mjs ../public/practice/sim/bin -v1
```

## Browser runtime (`public/practice/sim/`)

- `sim.js`: page API. `createSim()`, then `await sim.init(onProgress)`, `await sim.run({ files, top, timeoutMs, onLog })`, `sim.stop()`.
- `worker.js`: module Web Worker. Downloads the three `.wasm` files with progress, compiles them once, and runs `pipeline.js`. Output is streamed back in batches while the run goes on.
- Timeout (default 10 s), Stop and the 200 KB output cap all work the same way: the page terminates the worker and starts a new one. The new worker reuses the compiled `WebAssembly.Module`s (sent back with `ready`), so it is ready in well under 100 ms.
- The output cap can't stop a run from the inside: Emscripten's TTY layer catches exceptions thrown from output hooks and turns them into I/O errors, which `vvp` ignores. So the worker tells the page (`limit` message) and gets killed.
- Output is split into lines from raw bytes (`stdout`/`stderr` hooks), not with Emscripten's `print`, which never flushes a final line without a newline.

- `bin/`: the versioned build (`*-v1.wasm/.mjs`, `manifest-v1.json` with raw sizes for the progress bar, since Content-Length is the compressed size when Netlify uses brotli). `netlify.toml` caches `bin/` forever (immutable).
- `../sw.js`: Service Worker scoped to `/practice/`. It only intercepts `sim/bin/` (cache-first, so repeat visits never touch the network); every other request goes to the network untouched. Bumping `SIM_VERSION` changes the file, which installs a new worker that caches the new build and deletes older `practice-*` caches. `netlify.toml` serves `sw.js` with `no-cache`.
- `sim.preload()` starts loading when the browser is idle (`requestIdleCallback`); call it as soon as a problem page opens. `registerCache()` installs the Service Worker.
- `loader.js`: `mountSimStatus(el, sim)` shows "Downloading simulator… X / Y MB" → "Initializing…" → "Ready ✓", or a fallback message with an EDA Playground link if WASM can't load.

Browser test (Chrome and Firefox through Playwright; checks progress, grading, VCD, compile errors, timeout, Stop and the output cap):

```bash
npm i playwright            # anywhere; point PLAYWRIGHT_FROM at that package.json
npx playwright install firefox
PLAYWRIGHT_FROM=/path/to/package.json node test/browser-test.mjs chrome
PLAYWRIGHT_FROM=/path/to/package.json node test/browser-test.mjs firefox
```

Loading and caching test (loader states, Service Worker cache, second load with zero `.wasm` requests, old cache deleted, idle preload, fallback):

```bash
PLAYWRIGHT_FROM=/path/to/package.json node test/cache-test.mjs chrome    # or firefox
```

2026-12-21: all 10 runtime checks and all 5 cache checks pass in Chrome 159 and Firefox 162. Safari/WebKit isn't tested yet: Playwright's WebKit needs system libraries installed with sudo.

## Practice page and tests

- Pages: `src/pages/practice/[id].astro`, one page per problem with the collapsible sidebar, and `src/pages/practice/playground.astro`, the multi-file Playground (`public/practice/playground.js`). `/practice` redirects to the first problem. The pipeline compiles only `.v`/`.sv` files; every file is in the simulator's working folder, so `` `include `` and `$readmemh` find them. `simulate: false` compiles only. `public/practice/app.js` runs the editor, simulator and results, reading the problem from the JSON the page embeds. The editor is CodeMirror 6, bundled once into `public/practice/vendor/editor-v3.js` by `practice-editor/` (`cd practice-editor && npm install && npm run build`; self-hosted, no CDN).
- Problems: `src/data/practice/problems/*.js`, put in sections by `src/data/practice/index.js`, which documents the format. The testbench prints `TEST <n> PASS | <what>` or `TEST <n> FAIL expected=<v> got=<v> | <what>`, then `SUMMARY <passed>/<total>`. Each test should start from a known state, so one bug fails only the tests about it, and must check edge values (max count, wrap, hold at max).
- Reference solutions live in `test/solutions/<id>.v` (not deployed, so answers aren't shipped).

| Test | What it checks |
| --- | --- |
| `node test/counter-test.mjs ../public/practice/sim/bin -v1` | WASM pipeline in Node |
| `node test/pipeline-test.mjs` | playground features in Node: several files, `` `include ``, `$readmemh` data files, compile-only, errors in any file, top module |
| `node test/problems-test.mjs` | every problem: the reference solution passes, the starter fails, and typical mistakes (mutants) fail exactly the right tests |
| `node test/browser-test.mjs chrome\|firefox` | runtime: grading, VCD, compile errors, timeout, Stop, output cap |
| `node test/cache-test.mjs chrome\|firefox` | loader states, Service Worker cache, preload, fallback |
| `node test/practice-test.mjs chrome\|firefox [shots-dir]` | the pages end to end against `dist/` (run `npm run build` first): acceptance tests 1–6, plus every problem solved through its page |
| `node test/playground-test.mjs chrome\|firefox [shots-dir]` | the Playground end to end against `dist/`: fresh files, run, compile-only, errors in other files, include/readmemh/top, add/rename/delete tabs, persistence, zip download, share links (open, restore, broken link), timeout |

Browser tests need `PLAYWRIGHT_FROM=/path/to/package.json` pointing at a folder with `playwright` installed.

## Sizes (v1)

| File | Raw | Brotli -q11 |
| --- | ---: | ---: |
| ivl-v1.wasm | 1,864,874 | 486,032 |
| vvp-v1.wasm | 1,188,553 | 310,892 |
| ivlpp-v1.wasm | 100,875 | 35,465 |
| ivl-v1.mjs | 66,279 | 16,817 |
| vvp-v1.mjs | 64,852 | 16,530 |
| ivlpp-v1.mjs | 59,990 | 15,157 |
| **Total** | **3.35 MB** | **0.88 MB** |

## License

Icarus Verilog is free software under the GNU General Public License, version 2 or later. Copyright (c) 1999-2026 Stephen Williams and others.

The WebAssembly files served from `/practice/sim/bin/` (`ivlpp`, `ivl`, `vvp` `.wasm` and their `.mjs` glue) are built from Icarus Verilog and covered by the same license. Their complete corresponding source is the upstream commit pinned above, plus `patches/iverilog-wasm-port.patch` and the build scripts in this folder. The patch and build scripts are distributed under GPL-2.0-or-later.

The rest of the website (pages, styles, the practice UI and problem content) is separate work that talks to the simulator only through files in its in-memory file system, and it is not covered by this notice.
