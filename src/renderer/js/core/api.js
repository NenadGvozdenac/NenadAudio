// The main-process API exposed by the preload script (src/preload/index.js).
export const api = window.api;

// Event channels pushed by the main process (mirror of src/shared/channels.js "event").
export const EVENTS = Object.freeze({
  STATE: 'audio:state',
  METERS: 'audio:meters',
  ICON: 'audio:icon',
  INVENTORY: 'audio:inventory',
  HELPER: 'audio:helper',
  EQ_TEST_RESULT: 'audio:eq-test-result',
  EQ_CHANGED: 'eq:changed',
  BLUETOOTH: 'batteries:bluetooth',
  GHUB: 'batteries:ghub',
  ESTIMATES: 'batteries:estimates',
  PHONE_LINK: 'batteries:phone-link',
  UPDATE_STATUS: 'update:status',
});
