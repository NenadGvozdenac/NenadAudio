// Keeps the store in sync with the main process: initial snapshot plus pushed events.
import { api, EVENTS } from '../core/api.js';
import { store, update } from '../core/store.js';
import { onMeters } from '../components/meters.js';
import { onEqTestResult } from './actions.js';

async function loadEqConfig() {
  update({ eq: await api.eq.read() });
}

export async function startSync() {
  const snap = await api.init();
  Object.assign(store, {
    state: snap.state,
    inventory: snap.inventory,
    icons: snap.icons || {},
    helperRunning: snap.helperRunning,
    batteries: snap.batteries,
    ghub: snap.ghub,
    phoneLink: snap.phoneLink,
    estimates: snap.estimates || {},
    settings: snap.settings || {},
    update: snap.update,
  });

  api.on(EVENTS.STATE, (state) => {
    const first = !store.eq && state.eqapo;
    update({ state, helperRunning: true });
    if (first) loadEqConfig();
  });
  api.on(EVENTS.METERS, onMeters); // bypasses the store: ~30 updates per second
  api.on(EVENTS.ICON, (m) => {
    store.icons[m.path] = m.png;
  });
  api.on(EVENTS.INVENTORY, (inventory) => update({ inventory }));
  api.on(EVENTS.HELPER, (h) => update({ helperRunning: h.running }));
  api.on(EVENTS.EQ_TEST_RESULT, onEqTestResult);
  api.on(EVENTS.EQ_CHANGED, (eq) => update({ eq }));
  api.on(EVENTS.BLUETOOTH, (batteries) => update({ batteries }));
  api.on(EVENTS.GHUB, (ghub) => update({ ghub }));
  api.on(EVENTS.PHONE_LINK, (phoneLink) => update({ phoneLink }));
  api.on(EVENTS.UPDATE_STATUS, (status) => update({ update: status }));
  api.on(EVENTS.ESTIMATES, (estimates) => update({ estimates: estimates || {} }));

  if (store.state && store.state.eqapo) loadEqConfig();
}
