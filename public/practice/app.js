// Practice problem page: editor + hidden testbench + in-browser simulator.
// The page (src/pages/practice/[id].astro) renders the statement and embeds
// the problem's code fields as JSON in #problem-data.
import { createEditor } from './vendor/editor-v2.js';
import { createSim, registerCache } from './sim/sim.js';
import { mountSimStatus } from './sim/loader.js';

const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

// ---- Problem ----
// { id, module, ports, output, starter, testbench, top }
const problem = JSON.parse($('problem-data').textContent);
const solvedKey = `practice:${problem.id}:solved`;

// Mark solved problems in the sidebar (and keep it in step after a run).
function markSolved() {
  for (const link of document.querySelectorAll('[data-problem]')) {
    let solved = false;
    try { solved = localStorage.getItem(`practice:${link.dataset.problem}:solved`) === '1'; } catch { /* ignore */ }
    link.classList.toggle('solved', solved);
  }
}
markSolved();

// ---- Editor (code saved in this browser only) ----
const storageKey = `practice:${problem.id}:code`;
const load = () => { try { return localStorage.getItem(storageKey); } catch { return null; } };
const save = code => { try { localStorage.setItem(storageKey, code); } catch { /* private mode etc. */ } };
let saveTimer;
const root = $('practice');
const editor = createEditor({
  dark: root.classList.contains('dark'), // set before paint by the page
  parent: $('editor'),
  doc: load() ?? problem.starter,
  onRun: () => run(),
  onChange: code => { clearTimeout(saveTimer); saveTimer = setTimeout(() => save(code), 400); },
});
$('reset-code').addEventListener('click', () => {
  if (editor.getValue() !== problem.starter && !confirm('Replace your code with the starter code?')) return;
  editor.setValue(problem.starter);
  editor.setErrors([]);
  editor.focus();
});

// ---- Dark mode (panels + editor), remembered in this browser ----
const themeBtn = $('theme');
const applyTheme = dark => {
  root.classList.toggle('dark', dark);
  editor.setDark(dark);
  themeBtn.setAttribute('aria-pressed', String(dark));
  const label = dark ? 'Light mode' : 'Dark mode';
  themeBtn.setAttribute('aria-label', label);
  themeBtn.title = label;
};
applyTheme(root.classList.contains('dark'));
themeBtn.addEventListener('click', () => {
  const dark = !root.classList.contains('dark');
  applyTheme(dark);
  try { localStorage.setItem('practice:theme', dark ? 'dark' : 'light'); } catch { /* ignore */ }
});

// ---- Simulator: cache for repeat visits, load when the browser is idle ----
registerCache();
const sim = createSim();
const idle = window.requestIdleCallback ?? (fn => setTimeout(fn, 300));
let status;
idle(() => { status ??= mountSimStatus($('sim-status'), sim); }, { timeout: 2000 });

// ---- Run / Stop ----
const runBtn = $('run');
const stopBtn = $('stop');
runBtn.addEventListener('click', () => run());
if (/Mac|iPhone|iPad/.test(navigator.platform)) runBtn.querySelector('.shortcut').textContent = '⌘ Enter';
stopBtn.addEventListener('click', () => sim.stop());

const results = $('results');
const show = (...nodes) => results.replaceChildren(...nodes);

async function run() {
  if (sim.busy) return;
  status ??= mountSimStatus($('sim-status'), sim);
  runBtn.disabled = true;
  stopBtn.disabled = false;
  editor.setErrors([]);
  $('raw').hidden = true;
  show(el('p', { className: 'muted', textContent: 'Running…' }));
  try {
    if (!(await status.ready)) {
      show(el('p', { className: 'notice', textContent: 'The simulator could not load, so your code can’t run here. See the status above for another way to try it.' }));
      return;
    }
    const r = await sim.run({
      files: { 'design.v': editor.getValue(), 'tb.v': problem.testbench },
      top: problem.top,
      timeoutMs: 10_000,
    });
    render(r);
  } catch (e) {
    show(el('p', { className: 'notice', textContent: `Something went wrong: ${e.message}` }));
  } finally {
    runBtn.disabled = false;
    stopBtn.disabled = true;
  }
}

// ---- Results ----
const TEST = /^TEST (\d+) (PASS|FAIL)(?: expected=(\S+) got=(\S+))?(?: \| (.*))?$/;
const SUMMARY = /^SUMMARY (\d+)\/(\d+)/;
const DIAG = /^(design\.v|tb\.v):(\d+):\s*(.*)$/;

function render(r) {
  const lines = r.log.map(l => l.text);
  $('raw-log').textContent = lines.join('\n') || '(no output)';
  $('raw').hidden = false;

  if (r.status === 'timeout') return show(notice(
    'Stopped after 10 seconds: the simulation never finished. Look for a loop with no delay or event control, ' +
    'for example an always block without @(...), or a combinational loop.'));
  if (r.status === 'stopped') return show(notice('Stopped.'));
  if (r.status === 'output-limit') return show(notice(
    'Your design printed more than 200 KB, so the run was stopped. Remove $display calls inside always blocks.'));

  if (r.stage !== 'simulate') return show(...compileErrors(lines));

  const tests = lines.map(l => l.match(TEST)).filter(Boolean);
  const summary = lines.map(l => l.match(SUMMARY)).find(Boolean);
  if (!tests.length || !summary) {
    $('raw').open = true;
    return show(notice('The testbench didn’t report results. Check the raw log below.'));
  }
  const [passed, total] = [Number(summary[1]), Number(summary[2])];
  const allPass = passed === total;
  const head = el('p', { className: `summary ${allPass ? 'pass' : 'fail'}` },
    allPass ? `All ${total} tests passed` : `${passed} / ${total} tests passed`,
    el('span', { className: 'meta', textContent: `${r.ms} ms` }));
  const list = el('ol', { className: 'tests' }, ...tests.map(([, n, verdict, exp, got, what]) => {
    const pass = verdict === 'PASS';
    const body = el('span', {}, `Test ${n}: ${what ?? ''}`);
    if (!pass && exp !== undefined) body.append(el('span', { className: 'detail', textContent: `expected ${problem.output} = ${exp}, got ${problem.output} = ${got}` }));
    return el('li', { className: pass ? 'pass' : 'fail' }, el('span', { className: 'badge', textContent: verdict }), body);
  }));
  const actions = el('div', { className: 'actions' });
  for (const v of r.vcd ?? []) {
    if (v.omitted) { actions.append(el('span', { className: 'muted', textContent: `Waveform too large to download (${(v.bytes / 1e6).toFixed(1)} MB).` })); continue; }
    const url = URL.createObjectURL(new Blob([v.data], { type: 'text/plain' }));
    actions.append(el('a', { className: 'btn btn-secondary', href: url, download: v.name, textContent: `Download waveform (${v.name})` }));
  }
  show(head, list, actions);
  if (allPass) {
    try { localStorage.setItem(solvedKey, '1'); } catch { /* ignore */ }
    markSolved();
  }
}

function compileErrors(lines) {
  const diags = [];
  for (const line of lines) {
    const m = line.match(DIAG);
    if (m) diags.push({ file: m[1], line: Number(m[2]), message: m[3] });
  }
  if (!diags.length) {
    $('raw').open = true;
    return [notice('Your code didn’t compile. See the raw log below.')];
  }
  const mine = diags.filter(d => d.file === 'design.v');
  editor.setErrors(mine.map(d => ({
    line: d.line, message: d.message, severity: /warning/i.test(d.message) ? 'warning' : 'error',
  })));
  const items = diags.map(d => {
    if (d.file === 'design.v') {
      const jump = el('button', { type: 'button', textContent: `Line ${d.line}` });
      jump.addEventListener('click', () => editor.gotoLine(d.line));
      return el('li', {}, jump, `: ${d.message}`);
    }
    return el('li', {}, `Testbench line ${d.line}: ${d.message}`);
  });
  const nodes = [el('p', { className: 'summary fail', textContent: 'Compile error' }), el('ul', { className: 'errors' }, ...items)];
  if (mine.some(d => /syntax error/i.test(d.message))) nodes.push(el('p', { className: 'muted',
    textContent: 'Tip: a syntax error is often reported on the line after the real mistake, such as a missing semicolon.' }));
  if (!mine.length) nodes.push(el('p', { className: 'muted',
    textContent: `The testbench couldn’t use your module. Check that it is named ${problem.module} and has the ports ${listPorts(problem.ports)}.` }));
  else if (diags.some(d => d.file === 'tb.v')) nodes.push(el('p', { className: 'muted',
    textContent: 'Fix the errors in your code first: testbench errors are often caused by them.' }));
  return nodes;
}

function listPorts(ports) {
  return ports.length > 1 ? `${ports.slice(0, -1).join(', ')} and ${ports.at(-1)}` : ports.join('');
}

function notice(text) { return el('p', { className: 'notice', textContent: text }); }
