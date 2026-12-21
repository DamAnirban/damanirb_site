// Icarus Verilog pipeline on WebAssembly: ivlpp (preprocess) -> ivl (compile
// to .vvp) -> vvp (simulate). This does what the `iverilog` driver does with
// subprocesses. An Emscripten instance can run main() only once, so every
// stage gets a fresh instance per run (cheap when instantiated from an
// already-compiled WebAssembly.Module).
//
// Shared by the browser Worker (worker.js) and the Node test.
// Part of the Icarus Verilog WebAssembly build: see wasm-build/README.md (GPL-2.0-or-later).

const DIR = '/w';

// Byte-level stdout/stderr sink. Emscripten's print() only delivers complete
// lines and never flushes a trailing partial line (the runtime never exits),
// so we split lines ourselves and flush the rest after each stage.
function lineSink(onLine) {
  const decoder = new TextDecoder();
  let bytes = [];
  const emit = () => { const line = decoder.decode(new Uint8Array(bytes)); bytes = []; onLine(line); };
  return {
    write(b) { if (b === null) return; if (b === 10) emit(); else bytes.push(b < 0 ? b + 256 : b); },
    flush() { if (bytes.length) emit(); },
  };
}

// factories: { ivlpp, ivl, vvp }: (moduleOptions) => Promise<EmscriptenModule>
// files: { 'design.v': '...', 'tb.v': '...' }  (plain file names, no folders).
//   Only .v and .sv files are compiled. Every file is available by name for
//   `include (e.g. defs.vh) and to the simulation ($readmemh("mem.hex")).
// simulate: false stops after a successful compile (stage 'compile', exitCode 0).
// onLog(stream, text): optional, called for every output line as it happens
// onLimit(): optional, called once when output passes maxOutput. A running
//   simulation can't be interrupted from inside (Emscripten swallows exceptions
//   thrown from output hooks), so the caller should kill it: the Worker does.
//   Without onLimit the run continues and further output is dropped.
export async function runPipeline(factories, {
  files, top, maxOutput = 200_000, maxVcd = 5_000_000, onLog, onLimit, simulate = true,
}) {
  const log = [];
  let size = 0, truncated = false;
  const clean = t => t.replaceAll(`${DIR}/`, '');
  const push = (stream, text) => {
    if (truncated) return;
    text = clean(text);
    size += text.length + 1;
    if (size > maxOutput) {
      truncated = true;
      const note = `[output stopped: more than ${Math.round(maxOutput / 1000)} KB]`;
      log.push({ stream: 'stderr', text: note });
      onLog?.('stderr', note);
      onLimit?.();
      return;
    }
    log.push({ stream, text });
    onLog?.(stream, text);
  };
  // Module options for one stage: stdout lines go to onOut, stderr to the log.
  const io = (onOut = t => push('stdout', t)) => {
    const out = lineSink(onOut), err = lineSink(t => push('stderr', t));
    return { opts: { stdout: b => out.write(b), stderr: b => err.write(b) },
      flush() { out.flush(); err.flush(); } };
  };
  const run = (mod, stage, args) => {
    let rc;
    try { rc = mod.callMain(args) ?? 0; }
    catch (e) {
      if (e && typeof e.status === 'number') rc = e.status; // exit() / $finish
      else throw e;
    }
    stage.flush();
    return rc;
  };
  const done = (stage, exitCode, extra = {}) => ({
    stage, exitCode, ok: stage === 'simulate' && exitCode === 0 && !truncated, log, truncated, ...extra,
  });
  const names = Object.keys(files);
  for (const n of names) {
    if (!/^[\w.-]+$/.test(n)) throw new Error(`bad file name: ${n}`);
  }
  const sources = names.filter(n => /\.s?v$/i.test(n));
  if (!sources.length) throw new Error('no .v or .sv file to compile');
  // A missing final newline would glue a file's last line to the next file.
  const text = n => (files[n].endsWith('\n') ? files[n] : files[n] + '\n');

  // 1. Preprocess. -L keeps `line directives, so errors point at the user's file and line.
  //    ivlpp writes the preprocessed source to stdout: collect it separately.
  const ppOut = [];
  const ppIo = io(t => ppOut.push(t));
  const pp = await factories.ivlpp(ppIo.opts);
  pp.FS.mkdir(DIR);
  // A missing final newline would glue a file's last line to the next file.
  for (const n of names) pp.FS.writeFile(`${DIR}/${n}`, text(n));
  pp.FS.writeFile(`${DIR}/.defines`, `D:__ICARUS__=1\nI:${DIR}\n`); // I: `include search path
  pp.FS.writeFile(`${DIR}/.sources`, sources.map(n => `${DIR}/${n}`).join('\n') + '\n');
  let rc = run(pp, ppIo, ['-L', `-F${DIR}/.defines`, `-f${DIR}/.sources`, `-p${DIR}/.cdefines`]);
  if (rc !== 0) return done('preprocess', rc);

  // 2. Compile to vvp assembly, with the config file the driver writes for -g2012.
  const ccIo = io();
  const cc = await factories.ivl(ccIo.opts);
  cc.FS.mkdir(DIR);
  cc.FS.writeFile(`${DIR}/design.pp`, ppOut.join('\n') + '\n');
  cc.FS.writeFile(`${DIR}/iconfig`, [
    'basedir:/', 'module:system.vpi', 'module:v2005_math.vpi', 'module:v2009.vpi',
    'generation:2012', 'generation:specify', 'generation:no-interconnect',
    'generation:assertions', 'generation:xtypes', 'generation:io-range-error',
    'generation:no-strict-ca-eval', 'generation:no-strict-expr-width',
    'generation:no-shared-loop-index', 'generation:no-verilog-ams',
    'generation:no-strict-net-var-declaration', 'generation:no-strict-parameter-declaration',
    'generation:icarus-misc', 'warnings:', 'ignore_missing_modules:false',
    `out:${DIR}/design.vvp`,
    ...(top ? [`root:${top}`] : []),
    'functor:cprop', 'functor:nodangle', 'flag:DLL=vvp.tgt', '',
  ].join('\n'));
  rc = run(cc, ccIo, [`-C${DIR}/iconfig`, '--', `${DIR}/design.pp`]);
  if (rc !== 0) return done('compile', rc);
  if (!simulate) return done('compile', 0, { compiledOnly: true });
  const vvpCode = cc.FS.readFile(`${DIR}/design.vvp`);

  // 3. Simulate. -n: $stop ends the run instead of opening the interactive prompt.
  const simIo = io();
  const sim = await factories.vvp(simIo.opts);
  sim.FS.mkdir(DIR);
  sim.FS.chdir(DIR);
  for (const n of names) if (!sources.includes(n)) sim.FS.writeFile(`${DIR}/${n}`, files[n]); // data files
  sim.FS.writeFile(`${DIR}/design.vvp`, vvpCode);
  rc = run(sim, simIo, ['-n', `${DIR}/design.vvp`]);
  const vcd = [];
  for (const name of sim.FS.readdir(DIR)) {
    if (!name.endsWith('.vcd')) continue;
    const bytes = sim.FS.stat(`${DIR}/${name}`).size;
    vcd.push(bytes > maxVcd
      ? { name, bytes, omitted: true }
      : { name, bytes, data: sim.FS.readFile(`${DIR}/${name}`, { encoding: 'utf8' }) });
  }
  return done('simulate', rc, { vcd });
}
