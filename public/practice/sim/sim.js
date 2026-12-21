// Main-thread API for the in-browser Verilog simulator.
//
//   import { createSim } from '/practice/sim/sim.js';
//   const sim = createSim();
//   await sim.init(p => ...);   // p: { phase: 'download', loaded, total } | { phase: 'compile' } | { phase: 'ready' }
//   const r = await sim.run({ files: { 'design.v': src, 'tb.v': tb }, top: 'tb', timeoutMs: 10000, onLog });
//   const c = await sim.run({ files, simulate: false });   // compile only
//   sim.stop();                 // ends the current run (status 'stopped')
//   sim.preload();              // start init when the browser is idle (call on page open)
//   registerCache();            // install the /practice/ Service Worker (instant repeat visits)
//
// run() resolves with:
//   { status: 'done', stage: 'preprocess' | 'compile' | 'simulate', exitCode, ok,
//     log: [{ stream, text }], truncated, vcd: [{ name, bytes, data? , omitted? }], ms }
//   { status: 'timeout' | 'stopped', log }   (the worker was killed and respawned)
//   { status: 'output-limit', log, truncated: true }   (output passed maxOutput; killed too)
// It rejects only if the simulator itself fails (for example, WASM can't load).

export const SIM_VERSION = 'v1'; // keep in step with wasm-build/build.sh and ../sw.js

export function registerCache() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url), { scope: new URL('../', import.meta.url).pathname })
    .catch(() => { /* caching is optional: the simulator still works without it */ });
}

export function createSim({ version = SIM_VERSION } = {}) {
  const workerUrl = new URL('./worker.js', import.meta.url);
  let worker = null;
  let ready = null;       // Promise for the current worker's init
  let modules = null;     // compiled WASM, reused when respawning
  let progressCb = null;
  let current = null;     // the run in progress
  let nextId = 1;

  function spawn() {
    worker = new Worker(workerUrl, { type: 'module' });
    ready = new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        switch (data.type) {
          case 'progress': progressCb?.(data); break;
          case 'ready':
            modules = data.modules;
            progressCb?.({ phase: 'ready' });
            resolve();
            break;
          case 'log':
            if (current?.id === data.id) {
              for (const [stream, text] of data.lines) {
                current.log.push({ stream, text });
                current.onLog?.(stream, text);
              }
            }
            break;
          case 'limit':
            if (current?.id === data.id) kill('output-limit');
            break;
          case 'result':
            if (current?.id === data.id) finish({ status: 'done', ...data.result, log: current.log });
            break;
          case 'error':
            if (data.id != null && current?.id === data.id) {
              const c = current; current = null; clearTimeout(c.timer); c.reject(new Error(data.message));
            } else reject(new Error(data.message));
            break;
        }
      };
      worker.onerror = e => { e.preventDefault?.(); reject(new Error(e.message || 'worker failed to start')); };
    });
    worker.postMessage({ type: 'init', version, modules });
    return ready;
  }

  function finish(result) {
    const c = current;
    if (!c) return;
    current = null;
    clearTimeout(c.timer);
    c.resolve(result);
  }

  // Kill a stuck run: terminate the worker and start a fresh one in the
  // background (instant, since the compiled modules are reused).
  function kill(status) {
    if (!current) return;
    worker.terminate();
    const log = current.log;
    finish(status === 'output-limit' ? { status, log, truncated: true } : { status, log });
    spawn().catch(() => { worker?.terminate(); ready = null; });
  }

  return {
    get busy() { return current !== null; },

    // Safe to call again after preload() or after a failure (it retries).
    init(onProgress) {
      if (onProgress) progressCb = onProgress;
      if (typeof WebAssembly !== 'object' || typeof Worker !== 'function') {
        return Promise.reject(new Error('this browser does not support WebAssembly workers'));
      }
      if (!ready) {
        spawn().catch(() => { worker?.terminate(); ready = null; });
      }
      return ready;
    },

    preload() {
      const go = () => this.init().catch(() => {});
      if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 3000 });
      else setTimeout(go, 500);
    },

    async run({ files, top, timeoutMs = 10_000, maxOutput = 200_000, onLog, simulate = true } = {}) {
      if (current) throw new Error('a run is already in progress');
      await this.init();
      return new Promise((resolve, reject) => {
        const id = nextId++;
        current = { id, log: [], onLog, resolve, reject };
        current.timer = setTimeout(() => kill('timeout'), timeoutMs);
        worker.postMessage({ type: 'run', id, files, top, maxOutput, simulate });
      });
    },

    stop() { kill('stopped'); },
  };
}
