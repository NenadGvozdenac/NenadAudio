// Automatic updates from GitHub Releases (electron-updater).
// Checks at startup and every few hours, downloads a newer version in the background and reports
// its progress as a status object; installing is decided by the application (see application.js).
const { EventEmitter } = require('events');

const CHECK_INTERVAL_MS = 6 * 3600000;

function describeError(err) {
  const msg = String((err && err.message) || err);
  if (/\b404\b/.test(msg)) return 'no release is published on GitHub yet';
  if (/ENOTFOUND|ETIMEDOUT|ECONNRESET|net::ERR_/.test(msg)) return 'no internet connection to GitHub';
  return msg.split('\n')[0];
}

class UpdaterService extends EventEmitter {
  /**
   * @param {object} opts
   * @param {boolean} opts.enabled            false in development and for the portable build
   * @param {() => void} opts.beforeInstall   lets the app really quit (not hide to the tray)
   */
  constructor({ app, enabled, beforeInstall }) {
    super();
    this.enabled = enabled;
    this.beforeInstall = beforeInstall;
    this.updater = null;
    this.timer = null;
    this.status = { state: enabled ? 'idle' : 'disabled', current: app.getVersion() };
  }

  snapshot() {
    return this.status;
  }

  set(patch) {
    this.status = { ...this.status, ...patch };
    this.emit('status', this.status);
  }

  start() {
    if (!this.enabled) return;
    const { autoUpdater } = require('electron-updater');
    this.updater = autoUpdater;
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true; // "Later" installs on the next quit
    autoUpdater.logger = null;

    autoUpdater.on('checking-for-update', () => this.set({ state: 'checking', error: null }));
    autoUpdater.on('update-not-available', () => this.set({ state: 'current', checkedAt: Date.now() }));
    autoUpdater.on('update-available', (info) => this.set({ state: 'downloading', version: info.version, percent: 0 }));
    autoUpdater.on('download-progress', (p) => this.set({ state: 'downloading', percent: Math.round(p.percent) }));
    autoUpdater.on('update-downloaded', (info) => this.set({ state: 'ready', version: info.version, percent: 100 }));
    autoUpdater.on('error', (err) => this.set({ state: 'error', error: describeError(err) }));

    this.check();
    this.timer = setInterval(() => this.check(), CHECK_INTERVAL_MS);
  }

  check() {
    // nothing to do while a download is running or an update waits to be installed
    if (!this.updater || ['downloading', 'ready'].includes(this.status.state)) return this.status;
    this.updater.checkForUpdates().catch(() => {}); // failures arrive through the 'error' event
    return this.status;
  }

  install() {
    if (!this.updater || this.status.state !== 'ready') return false;
    this.beforeInstall();
    this.updater.quitAndInstall(true, true); // silent installer, start the new version afterwards
    return true;
  }

  stop() {
    clearInterval(this.timer);
  }
}

module.exports = { UpdaterService };
