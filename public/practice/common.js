// Shared by the practice pages: problem pages (app.js) and the playground
// (playground.js).
import { createSim, registerCache } from './sim/sim.js';
import { mountSimStatus } from './sim/loader.js';

export const $ = id => document.getElementById(id);

export const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export const notice = text => el('p', { className: 'notice', textContent: text });

export const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private mode, full storage */ } },
};

// Dark mode for the panels and editor. The page applies the saved (or system)
// theme to `root` before paint; this wires up the toggle button.
export function setupTheme({ root, button, editor }) {
  const apply = dark => {
    root.classList.toggle('dark', dark);
    editor.setDark(dark);
    button.setAttribute('aria-pressed', String(dark));
    const label = dark ? 'Light mode' : 'Dark mode';
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  apply(root.classList.contains('dark'));
  button.addEventListener('click', () => {
    const dark = !root.classList.contains('dark');
    apply(dark);
    store.set('practice:theme', dark ? 'dark' : 'light');
  });
}

// The simulator: cached for repeat visits, loaded when the browser is idle.
// ready() mounts the status display (if not yet) and resolves true when the
// simulator can run.
export function setupSim(statusElement) {
  registerCache();
  const sim = createSim();
  let status;
  const mount = () => (status ??= mountSimStatus(statusElement, sim));
  const idle = window.requestIdleCallback ?? (fn => setTimeout(fn, 300));
  idle(mount, { timeout: 2000 });
  return { sim, ready: () => mount().ready };
}

// Show the platform's shortcut on a Run button (⌘ Enter on Apple devices).
export function shortcutLabel(button) {
  if (!/Mac|iPhone|iPad/.test(navigator.platform)) return;
  const label = button.querySelector('.shortcut');
  if (label) label.textContent = '⌘ Enter';
  if (button.title) button.title = button.title.replace('Ctrl+Enter', '⌘ Enter');
}

// Download links for VCD files from a run.
export function vcdLinks(vcd = []) {
  return vcd.map(v => {
    if (v.omitted) return el('span', { className: 'muted', textContent: `Waveform too large to download (${(v.bytes / 1e6).toFixed(1)} MB).` });
    const url = URL.createObjectURL(new Blob([v.data], { type: 'text/plain' }));
    return el('a', { className: 'btn btn-secondary', href: url, download: v.name, textContent: `Download waveform (${v.name})` });
  });
}

// "file.v:12: message" lines from the compiler, for files the user wrote.
export function parseDiagnostics(lines, fileNames) {
  const known = new Set(fileNames);
  const out = [];
  for (const line of lines) {
    const m = line.match(/^([\w.-]+):(\d+):\s*(.*)$/);
    // vvp's normal end-of-run notes ("tb.v:15: $finish called at 112") aren't problems.
    if (m && known.has(m[1]) && !/^\$(finish|stop) called/.test(m[3])) out.push({ file: m[1], line: Number(m[2]), message: m[3], severity: /warning/i.test(m[3]) ? 'warning' : 'error' });
  }
  return out;
}

export const STATUS_NOTICES = {
  timeout: 'Stopped after 10 seconds: the simulation never finished. End it with $finish, and look for a loop with no delay or event control, for example an always block without @(...), or a combinational loop.',
  stopped: 'Stopped.',
  'output-limit': 'More than 200 KB of output, so the run was stopped. Print less, for example remove $display calls inside always blocks.',
};
