// Page routing and rendering. A page is rebuilt only when its data signature changes;
// fast-changing values (volume, mute, meters) are patched in place.
import { $, $$, icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { overviewView } from '../views/overview.js';
import { batteriesView, FIT_LIMIT } from '../views/batteries.js';
import { devicesView } from '../views/devices.js';
import { appsView } from '../views/apps.js';
import { softwareView } from '../views/software/index.js';
import { equalizerSignature, equalizerView, patchEqualizer } from '../views/equalizer/index.js';
import { settingsView } from '../views/settings.js';
import { peripherals } from '../state/selectors.js';
import { collectMeters } from '../components/meters.js';
import { anySliderDragged, patchVolumes } from '../components/volume.js';
import { renderSidebar } from './sidebar.js';
import { renderLivePill } from './live-pill.js';
import { renderUpdateToast } from './update-toast.js';

// Order matches the sidebar, so Ctrl+1..8 follow it.
export const VIEWS = {
  overview: overviewView,
  batteries: batteriesView,
  outputs: () => devicesView('render'),
  inputs: () => devicesView('capture'),
  apps: appsView,
  software: softwareView,
  equalizer: equalizerView,
  settings: settingsView,
};

let lastSignature = '';

// Everything a page shows that is not patched in place; when it changes, the page is rebuilt.
function signature() {
  const st = store.state;
  if (!st) return 'none';
  const view = store.view;
  // the equalizer page repaints itself, rebuilding it would interrupt dragging and typing
  if (view === 'equalizer') return `${view}#${equalizerSignature()}`;
  const devs = st.devices.map((d) => [d.key, d.state, d.name, d.apos.length, d.sysFxDisabled, d.monitoring, d.rate, d.bits, d.mute, d.flow === 'capture' && d.volume < 0.25].join(':')).join('|');
  const sess = st.sessions.map((s) => [s.key, s.devKey, s.state, s.pid, store.icons[s.path] ? 1 : 0].join(':')).join('|');
  return [
    view, devs, sess, JSON.stringify(st.defaults), st.admin, st.inputMonitor, JSON.stringify(st.audiodg),
    store.eq ? store.eq.files.map((f) => f.modified).join() + store.eq.filters.length : '',
    store.showSilentSessions,
    view === 'software' ? `${(st.procs || []).length}:${store.inventory ? store.inventory.programs.length + ':' + store.inventory.appx.length : 0}` : '',
    view === 'settings' ? JSON.stringify(store.settings) + JSON.stringify(store.update) : '',
    // the minute keeps "Phone Link reading from ..." warnings current
    view === 'batteries' ? JSON.stringify(peripherals()) + Math.floor(Date.now() / 60000) : '',
    store.eqTest ? (store.eqTest.verdict || 'running') + store.eqTest.devKey : '',
  ].join('#');
}

export function render(force = false) {
  renderLivePill();
  renderSidebar();
  renderUpdateToast();
  const main = $('#view');
  if (!store.state) {
    main.innerHTML = `<div class="empty" style="margin-top:80px">${icon('RefreshCw', 26)}<p>Connecting to the Windows audio system...</p></div>`;
    return;
  }
  const sig = signature();
  if (force || (sig !== lastSignature && !anySliderDragged())) {
    const scroll = main.scrollTop;
    const openDetails = $$('details', main).map((d) => d.open);
    main.innerHTML = `<div class="${force ? 'fade-in' : ''}">${VIEWS[store.view]()}</div>`;
    // Batteries with up to four devices fills the window as a 2 x 2 grid instead of scrolling.
    main.classList.toggle('fit', store.view === 'batteries' && peripherals().length <= FIT_LIMIT);
    $$('details', main).forEach((d, i) => {
      if (openDetails[i]) d.open = true;
    });
    main.scrollTop = force ? 0 : scroll;
    lastSignature = sig;
    collectMeters();
  }
  patchVolumes();
  if (store.view === 'equalizer') patchEqualizer();
}

export function go(view) {
  if (!VIEWS[view]) return;
  store.view = view;
  $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === view));
  render(true);
}
