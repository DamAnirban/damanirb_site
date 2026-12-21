// Practice problem page: editor + hidden testbench + in-browser simulator.
// The page (src/pages/practice/[id].astro) renders the statement and embeds
// the problem's code fields as JSON in #problem-data.
import { createEditor } from './vendor/editor-v3.js';
import {
  $, el, notice, store, setupTheme, setupSim, shortcutLabel, vcdLinks, parseDiagnostics, STATUS_NOTICES,
} from './common.js';

// ---- Problem ----
// { id, module, ports, output, starter, testbench, top }
const problem = JSON.parse($('problem-data').textContent);
const solvedKey = `practice:${problem.id}:solved`;

// The sidebar marks solved problems on load; refresh it after a solve.
const markSolved = () => window.practiceMarkSolved?.();

// ---- Editor (code saved in this browser only) ----
const storageKey = `practice:${problem.id}:code`;
// Saves are batched (400 ms), and flushed when the page is hidden or left.
let saveTimer = 0;
const saveNow = () => { clearTimeout(saveTimer); saveTimer = 0; store.set(storageKey, editor.getValue()); };
addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) saveNow(); });
const root = $('practice');
const editor = createEditor({
  dark: root.classList.contains('dark'), // set before paint by the page
  parent: $('editor'),
  doc: store.get(storageKey) ?? problem.starter,
  onRun: () => run(),
  onChange: () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400); },
});
$('reset-code').addEventListener('click', () => {
  if (editor.getValue() !== problem.starter && !confirm('Replace your code with the starter code?')) return;
  editor.setValue(problem.starter);
  editor.setErrors([]);
  editor.focus();
});

setupTheme({ root, button: $('theme'), editor });
const { sim, ready } = setupSim($('sim-status'));

// ---- Run / Stop ----
const runBtn = $('run');
const stopBtn = $('stop');
runBtn.addEventListener('click', () => run());
shortcutLabel(runBtn);
stopBtn.addEventListener('click', () => sim.stop());

const results = $('results');
const show = (...nodes) => results.replaceChildren(...nodes);

async function run() {
  if (sim.busy) return;
  runBtn.disabled = true;
  stopBtn.disabled = false;
  editor.setErrors([]);
  $('raw').hidden = true;
  show(el('p', { className: 'muted', textContent: 'Running…' }));
  try {
    if (!(await ready())) {
      show(notice('The simulator could not load, so your code can’t run here. See the status above for another way to try it.'));
      return;
    }
    const r = await sim.run({
      files: { 'design.v': editor.getValue(), 'tb.v': problem.testbench },
      top: problem.top,
      timeoutMs: 10_000,
    });
    render(r);
  } catch (e) {
    show(notice(`Something went wrong: ${e.message}`));
  } finally {
    runBtn.disabled = false;
    stopBtn.disabled = true;
  }
}

// ---- Results ----
const TEST = /^TEST (\d+) (PASS|FAIL)(?: expected=(\S+) got=(\S+))?(?: \| (.*))?$/;
const SUMMARY = /^SUMMARY (\d+)\/(\d+)/;

function render(r) {
  const lines = r.log.map(l => l.text);
  $('raw-log').textContent = lines.join('\n') || '(no output)';
  $('raw').hidden = false;

  if (STATUS_NOTICES[r.status]) return show(notice(STATUS_NOTICES[r.status]));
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
  show(head, list, el('div', { className: 'actions' }, ...vcdLinks(r.vcd)));
  if (allPass) {
    store.set(solvedKey, '1');
    markSolved();
  }
}

function compileErrors(lines) {
  const diags = parseDiagnostics(lines, ['design.v', 'tb.v']);
  if (!diags.length) {
    $('raw').open = true;
    return [notice('Your code didn’t compile. See the raw log below.')];
  }
  const mine = diags.filter(d => d.file === 'design.v');
  editor.setErrors(mine);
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
