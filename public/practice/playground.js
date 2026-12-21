// Verilog playground (src/pages/practice/playground.astro): your own files in
// tabs, Compile (check only) or Run (compile + simulate), full logs.
// Everything stays in this browser (localStorage key practice:playground).
import { createEditor } from './vendor/editor-v3.js';
import {
  $, el, notice, store, setupTheme, setupSim, shortcutLabel, vcdLinks, parseDiagnostics, STATUS_NOTICES,
} from './common.js';

const STORAGE_KEY = 'practice:playground';
const NAME = /^[\w.-]{1,64}$/;
const COMPILED = /\.s?v$/i;

// A fresh playground: two files with just a comment each.
const DEFAULT_FILES = [
  { name: 'design.v', text: '// Your design. Add more files with +, then press Run.\n\n' },
  { name: 'tb.v', text: '// Testbench: drives the design and prints what happens.\n\n' },
];

// ---- Workspace state ----
function loadWorkspace() {
  try {
    const saved = JSON.parse(store.get(STORAGE_KEY));
    if (saved?.files?.length && saved.files.every(f => NAME.test(f.name) && typeof f.text === 'string')) return saved;
  } catch { /* fall back to the default */ }
  return { files: structuredClone(DEFAULT_FILES), active: 'design.v', top: '' };
}
const ws = loadWorkspace();
// Saves are batched (300 ms), and flushed when the page is hidden or left,
// so a change made just before closing or reloading isn't lost.
let saveTimer = 0;
const saveNow = () => { clearTimeout(saveTimer); saveTimer = 0; store.set(STORAGE_KEY, JSON.stringify(ws)); };
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 300); };
addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && saveTimer) saveNow(); });
const file = name => ws.files.find(f => f.name === name);

// ---- Share links ----
// The files travel inside the link, after "#code=" (deflate-compressed JSON,
// base64url). Browsers never send the part after # to the server, so nothing
// is uploaded. Format: "1.<data>" compressed, "0.<data>" plain (fallback).
const SHARE_PREFIX = '#code=';
const BACKUP_KEY = 'practice:playground:backup';
const MAX_SHARED_BYTES = 500_000; // decoded size limit
const MAX_SHARED_FILES = 50;
const LONG_LINK = 8000;

const toB64url = bytes => {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};
const fromB64url = text => {
  const bin = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
};

async function encodeShare() {
  const data = { files: ws.files.map(f => [f.name, f.text]), active: ws.active, top: ws.top || '' };
  const json = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream === 'function') {
    const packed = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return `1.${toB64url(new Uint8Array(await new Response(packed).arrayBuffer()))}`;
  }
  return `0.${toB64url(json)}`;
}

async function decodeShare(token) {
  const version = token.slice(0, 2);
  let bytes = fromB64url(token.slice(2));
  if (version === '1.') {
    // Decompress with a size cap, so a hostile link can't fill memory.
    const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const chunks = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_SHARED_BYTES) throw new Error('too large');
      chunks.push(value);
    }
    bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
  } else if (version !== '0.' || bytes.length > MAX_SHARED_BYTES) {
    throw new Error('unknown format');
  }
  const data = JSON.parse(new TextDecoder().decode(bytes));
  const files = data?.files;
  const ok = Array.isArray(files) && files.length > 0 && files.length <= MAX_SHARED_FILES
    && files.every(f => Array.isArray(f) && NAME.test(f[0]) && typeof f[1] === 'string')
    && new Set(files.map(f => f[0])).size === files.length
    && (data.top === undefined || (typeof data.top === 'string' && /^[\w$]{0,64}$/.test(data.top)));
  if (!ok) throw new Error('bad contents');
  return {
    files: files.map(([name, text]) => ({ name, text })),
    active: files.some(f => f[0] === data.active) ? data.active : files[0][0],
    top: data.top ?? '',
  };
}

const sharedBanner = $('shared-banner');
function banner(...children) {
  const close = el('button', { type: 'button', className: 'banner-close', textContent: '×', title: 'Dismiss' });
  close.setAttribute('aria-label', 'Dismiss');
  close.addEventListener('click', () => { sharedBanner.hidden = true; });
  sharedBanner.replaceChildren(el('p', {}, ...children), close);
  sharedBanner.hidden = false;
}

// Opening a share link: load its files, keep the previous ones as a backup.
async function importShared() {
  if (!location.hash.startsWith(SHARE_PREFIX)) return;
  const token = location.hash.slice(SHARE_PREFIX.length);
  history.replaceState(null, '', location.pathname + location.search); // a reload shouldn't import again
  let shared;
  try {
    shared = await decodeShare(token);
  } catch {
    banner('This share link is broken or incomplete, so your own files are shown instead.');
    return;
  }
  const previous = store.get(STORAGE_KEY);
  if (previous) store.set(BACKUP_KEY, previous);
  Object.assign(ws, shared);
  store.set(STORAGE_KEY, JSON.stringify(ws));
  const count = `${shared.files.length} file${shared.files.length === 1 ? '' : 's'}`;
  if (!previous) { banner(`You opened a shared playground (${count}). It's now saved in this browser.`); return; }
  const restore = el('button', { type: 'button', className: 'btn-link', textContent: 'Restore my previous files' });
  restore.addEventListener('click', () => {
    const backup = JSON.parse(store.get(BACKUP_KEY));
    for (const f of ws.files) editor.closeDoc(f.name);
    Object.assign(ws, backup);
    store.set(STORAGE_KEY, JSON.stringify(ws));
    store.set(BACKUP_KEY, '');
    diagnostics = [];
    topInput.value = ws.top ?? '';
    open(ws.files.some(f => f.name === ws.active) ? ws.active : ws.files[0].name);
    clearOutput();
    banner('Your previous files are back.');
  });
  banner(`You opened a shared playground (${count}). Your previous files are kept: `, restore);
}
await importShared();
addEventListener('hashchange', () => { if (location.hash.startsWith(SHARE_PREFIX)) location.reload(); });
if (!ws.files.some(f => f.name === ws.active)) ws.active = ws.files[0].name;

const shareBox = $('share-box');
$('share').addEventListener('click', async () => {
  const link = `${location.origin}${location.pathname}${SHARE_PREFIX}${await encodeShare()}`;
  const input = el('input', { className: 'share-url', value: link, readOnly: true });
  input.setAttribute('aria-label', 'Share link');
  const status = el('span', { className: 'share-status muted', textContent: '' });
  const copy = el('button', { type: 'button', className: 'btn btn-secondary', textContent: 'Copy' });
  const doCopy = async () => {
    try { await navigator.clipboard.writeText(link); status.textContent = 'Copied'; }
    catch { input.select(); status.textContent = 'Press Ctrl+C to copy'; }
  };
  copy.addEventListener('click', doCopy);
  input.addEventListener('focus', () => input.select());
  const close = el('button', { type: 'button', className: 'banner-close', textContent: '×', title: 'Close' });
  close.setAttribute('aria-label', 'Close');
  close.addEventListener('click', () => { shareBox.hidden = true; });
  const note = link.length > LONG_LINK
    ? `This link is long (${link.length.toLocaleString()} characters); some apps cut long links. For big projects, use Download files.`
    : 'Anyone with this link gets a copy of these files. The code is inside the link itself; nothing is uploaded.';
  shareBox.replaceChildren(
    el('div', { className: 'share-row' }, input, copy, status, close),
    el('p', { className: 'muted', textContent: note }),
  );
  shareBox.hidden = false;
  await doCopy();
});

// ---- Editor ----
const root = $('practice');
const editor = createEditor({
  dark: root.classList.contains('dark'),
  parent: $('editor'),
  onRun: () => run(true),
  onChange: text => { file(ws.active).text = text; save(); },
});
setupTheme({ root, button: $('theme'), editor });

let diagnostics = []; // from the last compile, for every file
function open(name) {
  ws.active = name;
  editor.openDoc(name, file(name).text);
  editor.setErrors(diagnostics.filter(d => d.file === name));
  renderTabs();
  save();
}

// ---- Tabs ----
const tabs = $('tabs');
function renderTabs() {
  tabs.replaceChildren(...ws.files.map(f => {
    const active = f.name === ws.active;
    const errors = diagnostics.filter(d => d.file === f.name && d.severity === 'error').length;
    const tab = el('div', { className: `tab${active ? ' active' : ''}${COMPILED.test(f.name) ? '' : ' data'}` });
    const label = el('button', {
      type: 'button', className: 'tab-name', textContent: f.name,
      title: `${f.name}${COMPILED.test(f.name) ? '' : ' (not compiled: available to `include and $readmemh)'}. Double-click to rename.`,
    });
    if (active) label.setAttribute('aria-current', 'true');
    if (errors) label.append(el('span', { className: 'tab-errors', textContent: String(errors), title: `${errors} error(s)` }));
    // Clicking the open tab does nothing, so a double-click on it can rename it.
    label.addEventListener('click', () => { if (f.name !== ws.active) open(f.name); });
    label.addEventListener('dblclick', () => rename(f.name, tab));
    label.addEventListener('keydown', e => { if (e.key === 'F2') rename(f.name, tab); });
    tab.append(label);
    if (ws.files.length > 1) {
      const close = el('button', { type: 'button', className: 'tab-close', textContent: '×', title: `Delete ${f.name}` });
      close.setAttribute('aria-label', `Delete ${f.name}`);
      close.addEventListener('click', () => remove(f.name));
      tab.append(close);
    }
    return tab;
  }));
}

function validName(name, except) {
  if (!NAME.test(name)) return 'Use letters, digits, dots, dashes and underscores only.';
  if (ws.files.some(f => f.name === name && f.name !== except)) return `There is already a file called ${name}.`;
  return '';
}

function rename(name, tab) {
  const input = el('input', { className: 'tab-input', value: name, 'aria-label': 'File name' });
  input.setAttribute('aria-label', 'File name');
  tab.replaceChildren(input);
  input.focus();
  input.setSelectionRange(0, name.lastIndexOf('.') > 0 ? name.lastIndexOf('.') : name.length);
  let done = false;
  const finish = commit => {
    if (done) return;
    done = true;
    const next = input.value.trim();
    if (commit && next && next !== name) {
      const problem = validName(next, name);
      if (problem) { alert(problem); done = false; input.focus(); return; }
      file(name).name = next;
      editor.renameDoc(name, next);
      if (ws.active === name) ws.active = next;
      diagnostics = diagnostics.filter(d => d.file !== name);
      save();
    }
    renderTabs();
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

function remove(name) {
  const f = file(name);
  if (f.text.trim() && !confirm(`Delete ${name}? This can't be undone.`)) return;
  ws.files = ws.files.filter(x => x.name !== name);
  editor.closeDoc(name);
  diagnostics = diagnostics.filter(d => d.file !== name);
  if (ws.active === name) open(ws.files[0].name); else { renderTabs(); save(); }
}

$('add-file').addEventListener('click', () => {
  let n = 1;
  while (file(`untitled${n}.v`)) n++;
  const name = `untitled${n}.v`;
  ws.files.push({ name, text: '' });
  open(name);
  rename(name, [...tabs.children].at(-1));
});

$('reset-ws').addEventListener('click', () => {
  if (!confirm('Replace all your playground files with the example? This can’t be undone.')) return;
  for (const f of ws.files) editor.closeDoc(f.name);
  Object.assign(ws, { files: structuredClone(DEFAULT_FILES), active: 'design.v', top: '' });
  diagnostics = [];
  $('top').value = '';
  open('design.v');
  clearOutput();
});

// Top module: empty means every top-level module (Icarus's default).
const topInput = $('top');
topInput.value = ws.top ?? '';
topInput.addEventListener('input', () => { ws.top = topInput.value.trim(); save(); });

$('download').addEventListener('click', () => {
  const blob = zip(ws.files.map(f => ({ name: f.name, data: new TextEncoder().encode(f.text) })));
  const a = el('a', { href: URL.createObjectURL(blob), download: 'playground.zip' });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});

// ---- Compile / Run / Stop ----
const { sim, ready } = setupSim($('sim-status'));
const compileBtn = $('compile');
const runBtn = $('run');
const stopBtn = $('stop');
compileBtn.addEventListener('click', () => run(false));
runBtn.addEventListener('click', () => run(true));
stopBtn.addEventListener('click', () => sim.stop());
shortcutLabel(runBtn);

const logEl = $('log');
const summaryEl = $('summary');
const problemsEl = $('problems');
const actionsEl = $('actions');

function clearOutput() {
  logEl.replaceChildren();
  summaryEl.replaceChildren();
  problemsEl.replaceChildren();
  actionsEl.replaceChildren();
}

// Log lines arrive while the simulation runs; add them in batches per frame.
let pending = [];
let frame = 0;
function appendLog(stream, text) {
  pending.push([stream, text]);
  frame ||= requestAnimationFrame(flushLog);
}
function flushLog() {
  frame = 0;
  const atBottom = logEl.scrollHeight - logEl.scrollTop - logEl.clientHeight < 40;
  logEl.append(...pending.map(([stream, text]) => el('span', { className: stream === 'stderr' ? 'err' : '', textContent: `${text}\n` })));
  pending = [];
  if (atBottom) logEl.scrollTop = logEl.scrollHeight;
}

async function run(simulate) {
  if (sim.busy) return;
  const files = Object.fromEntries(ws.files.map(f => [f.name, f.text]));
  if (!ws.files.some(f => COMPILED.test(f.name))) {
    clearOutput();
    summaryEl.append(notice('Add a .v or .sv file to compile.'));
    return;
  }
  compileBtn.disabled = runBtn.disabled = true;
  stopBtn.disabled = false;
  clearOutput();
  diagnostics = [];
  editor.setErrors([]);
  renderTabs();
  summaryEl.append(el('p', { className: 'muted', textContent: simulate ? 'Compiling and running…' : 'Compiling…' }));
  try {
    if (!(await ready())) {
      summaryEl.replaceChildren(notice('The simulator could not load in this browser. See the status above for another way to run your code.'));
      return;
    }
    const r = await sim.run({ files, top: ws.top || undefined, simulate, timeoutMs: 10_000, onLog: appendLog });
    flushLog();
    report(r, simulate);
  } catch (e) {
    summaryEl.replaceChildren(notice(`Something went wrong: ${e.message}`));
  } finally {
    compileBtn.disabled = runBtn.disabled = false;
    stopBtn.disabled = true;
  }
}

function report(r, simulate) {
  const lines = r.log.map(l => l.text);
  if (!lines.length) logEl.append(el('span', { className: 'muted', textContent: '(no output)' }));
  if (STATUS_NOTICES[r.status]) { summaryEl.replaceChildren(notice(STATUS_NOTICES[r.status])); return; }

  diagnostics = parseDiagnostics(lines, ws.files.map(f => f.name));
  const errors = diagnostics.filter(d => d.severity === 'error');
  const warnings = diagnostics.filter(d => d.severity === 'warning');
  const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  let head;
  if (r.stage !== 'simulate' && r.exitCode !== 0) {
    head = el('p', { className: 'summary fail' }, 'Compile failed',
      el('span', { className: 'meta', textContent: errors.length ? count(errors.length, 'error') : 'see the log' }));
  } else if (r.compiledOnly) {
    head = el('p', { className: 'summary pass' }, 'Compiled',
      el('span', { className: 'meta', textContent: warnings.length ? count(warnings.length, 'warning') : 'no errors' }));
  } else {
    head = el('p', { className: 'summary pass' }, 'Simulation finished',
      el('span', { className: 'meta', textContent: `${r.ms} ms${r.exitCode ? ` · exit code ${r.exitCode}` : ''}` }));
  }
  summaryEl.replaceChildren(head);
  if (lines.some(l => /^No top level modules/.test(l))) {
    summaryEl.append(el('p', { className: 'muted',
      textContent: 'There’s no module to run yet. Write your design in design.v and a testbench module in tb.v that instantiates it, ends with $finish, and prints with $display or $monitor.' }));
  }

  if (diagnostics.length) {
    problemsEl.replaceChildren(...diagnostics.map(d => {
      const jump = el('button', { type: 'button', textContent: `${d.file}:${d.line}` });
      jump.addEventListener('click', () => { open(d.file); editor.gotoLine(d.line); });
      return el('li', { className: d.severity }, jump, ` ${d.message}`);
    }));
    if (errors.some(d => /syntax error/i.test(d.message))) {
      problemsEl.append(el('li', { className: 'tip', textContent: 'Tip: a syntax error is often reported on the line after the real mistake, such as a missing semicolon.' }));
    }
  }
  editor.setErrors(diagnostics.filter(d => d.file === ws.active));
  renderTabs();
  if (simulate) actionsEl.replaceChildren(...vcdLinks(r.vcd));
}

// ---- A minimal .zip writer (stored, no compression) for "Download files" ----
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = bytes => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function zip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  const header = (size, fields) => {
    const buf = new DataView(new ArrayBuffer(size));
    let at = 0;
    for (const [bytes, value] of fields) { bytes === 4 ? buf.setUint32(at, value, true) : buf.setUint16(at, value, true); at += bytes; }
    return new Uint8Array(buf.buffer);
  };
  for (const { name, data } of entries) {
    const nameBytes = new TextEncoder().encode(name);
    const crc = crc32(data);
    const local = header(30, [[4, 0x04034b50], [2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, data.length], [4, data.length], [2, nameBytes.length], [2, 0]]);
    parts.push(local, nameBytes, data);
    central.push(header(46, [[4, 0x02014b50], [2, 20], [2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 0x21], [4, crc], [4, data.length], [4, data.length],
      [2, nameBytes.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = header(22, [[4, 0x06054b50], [2, 0], [2, 0], [2, entries.length], [2, entries.length], [4, centralSize], [4, offset], [2, 0]]);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

open(ws.active);
// Opening the first file schedules a save, but nothing has changed yet:
// cancel it, so closing an untouched page never overwrites newer files
// saved by another tab.
clearTimeout(saveTimer);
saveTimer = 0;
