// Icarus Verilog pipeline on WebAssembly: ivlpp (preprocess) -> ivl (compile
// to .vvp) -> vvp (simulate). Mirrors what the `iverilog` driver does with
// subprocesses. Each Emscripten instance can run main() only once, so every
// stage gets a fresh instance per run (instantiating from a compiled
// WebAssembly.Module is cheap).
//
// factories: { ivlpp, ivl, vvp } -> async (moduleOptions) => Module
export async function runPipeline(factories, { files, top, maxOutput = 200_000 }) {
  const log = [];
  let size = 0, truncated = false;
  const push = (stream, text) => {
    if (truncated) return;
    size += text.length + 1;
    if (size > maxOutput) { truncated = true; log.push({ stream: 'stderr', text: `[output truncated at ${maxOutput} bytes]` }); return; }
    log.push({ stream, text });
  };
  const run = (mod, args) => {
    try { return mod.callMain(args) ?? 0; }
    catch (e) { if (e && typeof e.status === 'number') return e.status; throw e; }
  };
  const names = Object.keys(files);

  // 1. Preprocess. -L keeps `line directives, so errors point at the user's file and line.
  // ivlpp writes to stdout: collect raw lines, not log entries.
  const ppOut = [];
  const pp = await factories.ivlpp({ print: t => ppOut.push(t), printErr: t => push('stderr', t) });
  pp.FS.mkdir('/w');
  for (const n of names) pp.FS.writeFile(`/w/${n}`, files[n]);
  pp.FS.writeFile('/w/.defines', 'D:__ICARUS__=1\n');
  pp.FS.writeFile('/w/.sources', names.map(n => `/w/${n}`).join('\n') + '\n');
  let rc = run(pp, ['-L', '-F/w/.defines', '-f/w/.sources', '-p/w/.cdefines']);
  if (rc !== 0) return { stage: 'preprocess', exitCode: rc, log, truncated };

  // 2. Compile to vvp assembly. Same iconfig the driver writes for -g2012.
  const cc = await factories.ivl({ print: t => push('stdout', t), printErr: t => push('stderr', t) });
  cc.FS.mkdir('/w');
  cc.FS.writeFile('/w/design.pp', ppOut.join('\n') + '\n');
  const conf = [
    'basedir:/', 'module:system.vpi', 'module:v2005_math.vpi', 'module:v2009.vpi',
    'generation:2012', 'generation:specify', 'generation:no-interconnect',
    'generation:assertions', 'generation:xtypes', 'generation:io-range-error',
    'generation:no-strict-ca-eval', 'generation:no-strict-expr-width',
    'generation:no-shared-loop-index', 'generation:no-verilog-ams',
    'generation:no-strict-net-var-declaration', 'generation:no-strict-parameter-declaration',
    'generation:icarus-misc', 'warnings:', 'ignore_missing_modules:false', 'out:/w/design.vvp',
    ...(top ? [`root:${top}`] : []),
    'functor:cprop', 'functor:nodangle', 'flag:DLL=vvp.tgt', '',
  ].join('\n');
  cc.FS.writeFile('/w/iconfig', conf);
  rc = run(cc, ['-C/w/iconfig', '--', '/w/design.pp']);
  if (rc !== 0) return { stage: 'compile', exitCode: rc, log, truncated };
  const vvpCode = cc.FS.readFile('/w/design.vvp');

  // 3. Simulate.
  const sim = await factories.vvp({ print: t => push('stdout', t), printErr: t => push('stderr', t) });
  sim.FS.mkdir('/w');
  sim.FS.chdir('/w');
  sim.FS.writeFile('/w/design.vvp', vvpCode);
  rc = run(sim, ['-n', '/w/design.vvp']);
  const vcd = sim.FS.readdir('/w').filter(f => f.endsWith('.vcd'))
    .map(f => ({ name: f, data: sim.FS.readFile(`/w/${f}`, { encoding: 'utf8' }) }));
  return { stage: 'simulate', exitCode: rc, log, truncated, vcd };
}
