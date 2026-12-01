// "Start with Windows": the Windows login item for the app.
// In development it registers electron.exe with the app folder as argument.
class StartupService {
  constructor({ app, settings }) {
    this.app = app;
    this.settings = settings;
  }

  options(openAtLogin) {
    const args = this.settings.get('startHidden') ? ['--hidden'] : [];
    const appArgs = this.app.isPackaged ? args : [this.app.getAppPath(), ...args];
    return { openAtLogin, path: process.execPath, args: appArgs };
  }

  isEnabled() {
    return !!this.app.getLoginItemSettings(this.options(false)).openAtLogin;
  }

  setEnabled(on) {
    this.app.setLoginItemSettings(this.options(!!on));
  }

  // Re-registers the login item so its arguments follow the "start hidden" setting.
  syncArguments() {
    if (this.isEnabled()) this.setEnabled(true);
  }

  // True when Windows started the app at login and it should stay hidden.
  launchedHidden() {
    return process.argv.includes('--hidden');
  }
}

module.exports = { StartupService };
