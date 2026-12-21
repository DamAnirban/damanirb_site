// Simulator Web Worker (module worker). Loads the Icarus Verilog WASM modules,
// then runs compile -> simulate on request, off the page's main thread.
//
// Messages in:
//   { type: 'init', version, modules? }   modules: compiled WebAssembly.Modules from
//                                         an earlier worker (skips download + compile)
//   { type: 'run', id, files, top, maxOutput, simulate }   simulate: false = compile only
// Messages out:
//   { type: 'progress', phase: 'download' | 'compile', loaded, total }
//   { type: 'ready', modules }            modules are sent back so a respawned
//                                         worker can start instantly
//   { type: 'log', id, lines: [[stream, text], ...] }   streamed while running
//   { type: 'limit', id }                 output passed maxOutput: the page kills this worker
//   { type: 'result', id, result }
//   { type: 'error', id?, message }
import { runPipeline } from './pipeline.js';

const NAMES = ['ivlpp', 'ivl', 'vvp'];
let factories = null;

// Total bytes for the progress bar: the raw sizes from the build manifest.
// Content-Length can't be used: with brotli/gzip it's the compressed size
// (or missing), while the stream gives us decompressed bytes.
async function fetchWithProgress(urls, sizes, onProgress) {
  const responses = await Promise.all(urls.map(async u => {
    const r = await fetch(u);
    if (!r.ok) throw new Error(`${u}: HTTP ${r.status}`);
    return r;
  }));
  let total = sizes.reduce((a, b) => a + b, 0);
  let loaded = 0;
  return Promise.all(responses.map(async r => {
    if (!r.body) return new Uint8Array(await r.arrayBuffer());
    const reader = r.body.getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      loaded += value.length;
      if (loaded > total) total = loaded;
      onProgress(loaded, total);
    }
    const out = new Uint8Array(size);
    let off = 0;
    for (const c of chunks) { out.set(c, off); off += c.length; }
    return out;
  }));
}

async function init({ version, modules }) {
  const base = new URL('./bin/', import.meta.url);
  const file = (n, ext) => `${n}-${version}.${ext}`;
  const url = (n, ext) => new URL(file(n, ext), base).href;
  if (!modules) {
    let sizes = [];
    try {
      const manifest = await (await fetch(new URL(`manifest-${version}.json`, base))).json();
      sizes = NAMES.map(n => manifest.files[file(n, 'wasm')] ?? 0);
    } catch { /* progress then shows bytes without a total */ }
    const binaries = await fetchWithProgress(NAMES.map(n => url(n, 'wasm')), sizes,
      (loaded, total) => postMessage({ type: 'progress', phase: 'download', loaded, total }));
    postMessage({ type: 'progress', phase: 'compile' });
    modules = await Promise.all(binaries.map(b => WebAssembly.compile(b)));
  }
  const glue = await Promise.all(NAMES.map(n => import(url(n, 'mjs'))));
  factories = {};
  NAMES.forEach((n, i) => {
    const create = glue[i].default;
    const mod = modules[i];
    factories[n] = opts => create({
      ...opts,
      // Use our compiled module instead of letting the glue fetch the .wasm.
      instantiateWasm(imports, ok) {
        WebAssembly.instantiate(mod, imports).then(inst => ok(inst, mod));
        return {};
      },
    });
  });
  postMessage({ type: 'ready', modules });
}

async function run({ id, files, top, maxOutput, simulate = true }) {
  // Stream output in batches so a run that hangs or is stopped still shows
  // what it printed. postMessage works while WASM is running synchronously.
  let batch = [];
  let last = performance.now();
  const flush = () => {
    if (batch.length) postMessage({ type: 'log', id, lines: batch });
    batch = [];
    last = performance.now();
  };
  const onLog = (stream, text) => {
    batch.push([stream, text]);
    if (batch.length >= 200 || performance.now() - last > 100) flush();
  };
  const t0 = performance.now();
  const onLimit = () => { flush(); postMessage({ type: 'limit', id }); };
  const result = await runPipeline(factories, { files, top, maxOutput, onLog, onLimit, simulate });
  flush();
  result.ms = Math.round(performance.now() - t0);
  delete result.log; // already streamed
  postMessage({ type: 'result', id, result });
}

onmessage = async ({ data }) => {
  try {
    if (data.type === 'init') await init(data);
    else if (data.type === 'run') {
      if (!factories) throw new Error('simulator not initialized');
      await run(data);
    }
  } catch (e) {
    postMessage({ type: 'error', id: data.id, message: String(e?.message ?? e) });
  }
};
