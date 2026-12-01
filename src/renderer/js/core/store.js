// Single source of UI state. Data arrives from the main process (see shell/sync.js);
// views read it through state/selectors.js. update() notifies subscribers (the router re-renders).

export const store = {
  // from the native helper
  state: null, // audio devices, sessions, defaults, Equalizer APO registration...
  inventory: null, // installed programs and Store packages
  icons: {}, // executable path -> base64 PNG
  helperRunning: false,
  batteries: null, // Bluetooth / DualSense battery levels
  // from other services
  ghub: null, // Logitech G HUB devices
  phoneLink: null, // exact phone battery from Microsoft Phone Link
  estimates: {}, // learned battery time left
  eq: null, // parsed Equalizer APO config
  settings: {},
  update: null, // auto-update status from the main process
  // UI only
  view: 'overview',
  showSilentSessions: false,
  eqTest: null, // tone test progress and result
};

const listeners = new Set();

export function update(patch) {
  Object.assign(store, patch);
  for (const fn of listeners) fn();
}

export function subscribe(fn) {
  listeners.add(fn);
}
