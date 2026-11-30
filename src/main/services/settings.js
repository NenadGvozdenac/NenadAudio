// User settings persisted in settings.json.
const DEFAULTS = Object.freeze({
  inputMonitor: false, // keep a capture stream open so input levels can be metered
  tray: false, // closing the window hides it to the tray
  startHidden: false, // when started with Windows, stay in the tray
});

class SettingsService {
  constructor(store) {
    this.store = store;
    this.values = { ...DEFAULTS, ...store.read({}) };
  }

  get(key) {
    return this.values[key];
  }

  all() {
    return { ...this.values };
  }

  set(key, value) {
    if (!(key in DEFAULTS)) throw new Error(`unknown setting: ${key}`);
    this.values[key] = value;
    this.store.write(this.values);
  }
}

module.exports = { SettingsService, SETTINGS_DEFAULTS: DEFAULTS };
