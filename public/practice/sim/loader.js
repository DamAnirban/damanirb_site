// Simulator status for the side panel:
//   "Downloading simulator… X / Y MB" -> "Initializing…" -> "Ready ✓"
//   or, if WebAssembly can't load, a message with a link to EDA Playground.
//
//   import { mountSimStatus } from '/practice/sim/loader.js';
//   const status = mountSimStatus(document.querySelector('#sim-status'), sim);
//   status.ready  // Promise<boolean>: true when the simulator can run
//
// Renders plain elements with sim-status* classes; the page styles them.
// data-state on the root is one of: loading | init | ready | error.
const mb = n => (n / 1e6).toFixed(1);

export function mountSimStatus(root, sim) {
  root.replaceChildren();
  root.classList.add('sim-status');
  root.setAttribute('role', 'status');
  root.setAttribute('aria-live', 'polite');

  const label = document.createElement('span');
  label.className = 'sim-status-label';
  const bar = document.createElement('progress');
  bar.className = 'sim-status-bar';
  bar.max = 1;
  bar.hidden = true;
  root.append(label, bar);

  const set = (state, text) => { root.dataset.state = state; label.textContent = text; };
  set('loading', 'Loading simulator…');

  const ready = sim.init(p => {
    if (p.phase === 'download') {
      bar.hidden = false;
      if (p.total) {
        bar.value = p.loaded / p.total;
        set('loading', `Downloading simulator… ${mb(p.loaded)} / ${mb(p.total)} MB`);
      } else {
        bar.removeAttribute('value'); // indeterminate
        set('loading', `Downloading simulator… ${mb(p.loaded)} MB`);
      }
    } else if (p.phase === 'compile') {
      bar.hidden = true;
      set('init', 'Initializing…');
    }
  }).then(() => {
    bar.hidden = true;
    set('ready', 'Ready ✓');
    return true;
  }, err => {
    bar.hidden = true;
    set('error', 'The simulator could not load (unsupported browser or network problem). ');
    const link = document.createElement('a');
    link.href = 'https://www.edaplayground.com/';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Try your code on EDA Playground';
    const detail = document.createElement('small');
    detail.className = 'sim-status-detail';
    detail.textContent = String(err?.message ?? err);
    label.append(link, document.createElement('br'), detail);
    return false;
  });

  return { ready };
}
