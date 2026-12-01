// Applies a setting change to every service it affects and returns the settings the UI shows.
class SettingsController {
  constructor({ app, settings, helper, tray, startup, window }) {
    this.app = app;
    this.settings = settings;
    this.helper = helper;
    this.tray = tray;
    this.startup = startup;
    this.window = window;
  }

  view() {
    return {
      ...this.settings.all(),
      openAtLogin: this.startup.isEnabled(),
      version: this.app.getVersion(),
      dev: !this.app.isPackaged,
    };
  }

  set(key, value) {
    const on = !!value;
    switch (key) {
      case 'inputMonitor':
        this.settings.set(key, on);
        this.helper.setInputMonitor(on);
        break;
      case 'tray':
        this.settings.set(key, on);
        this.tray.setEnabled(on);
        // without a tray icon a hidden window could not be reopened
        if (!on && !this.window.isVisible()) this.window.show();
        break;
      case 'startHidden':
        this.settings.set(key, on);
        this.startup.syncArguments();
        break;
      case 'openAtLogin':
        this.startup.setEnabled(on);
        break;
      default:
        console.warn(`ignored unknown setting "${key}"`);
    }
    return this.view();
  }
}

module.exports = { SettingsController };
