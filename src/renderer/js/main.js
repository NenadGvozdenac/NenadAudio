// Renderer entry point.
import { $$, icon } from './core/dom.js';
import { store, subscribe } from './core/store.js';
import { startMeterLoop } from './components/meters.js';
import { go, render } from './shell/router.js';
import { bindActions, runEqTestOnActiveOutput } from './shell/actions.js';
import { startSync } from './shell/sync.js';
import { bindEqualizer } from './views/equalizer/index.js';

async function main() {
  $$('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon, 18)));
  bindActions();
  bindEqualizer();
  subscribe(() => render());
  await startSync();
  render(true);
  startMeterLoop();
}

// Hooks for the development screenshot runner (src/main/dev/capture.js).
window.__nenad = { go, runEqTestOnActiveOutput, store };

main();
