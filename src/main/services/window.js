// The main application window.
const { BrowserWindow, screen } = require('electron');

const BACKGROUND = '#0a0c11';

class WindowService {
  /**
   * @param {object} opts
   * @param {() => boolean} opts.shouldHideOnClose  true while "keep running in the tray" is on
   */
  constructor({ title, iconPath, preloadPath, indexPath, shouldHideOnClose }) {
    this.title = title;
    this.iconPath = iconPath;
    this.preloadPath = preloadPath;
    this.indexPath = indexPath;
    this.shouldHideOnClose = shouldHideOnClose;
    this.win = null;
  }

  get webContents() {
    return this.win ? this.win.webContents : null;
  }

  create({ startHidden }) {
    const area = screen.getPrimaryDisplay().workAreaSize;
    const win = new BrowserWindow({
      width: Math.min(1680, Math.round(area.width * 0.92)),
      height: Math.min(1050, Math.round(area.height * 0.92)),
      minWidth: 1100,
      minHeight: 720,
      center: true,
      show: false,
      backgroundColor: BACKGROUND,
      title: this.title,
      icon: this.iconPath,
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: BACKGROUND, symbolColor: '#9aa4b2', height: 44 },
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    this.win = win;
    win.removeMenu();
    win.once('ready-to-show', () => {
      if (!startHidden) win.show();
    });
    win.on('close', (e) => {
      if (this.shouldHideOnClose()) {
        e.preventDefault();
        win.hide();
      }
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.loadFile(this.indexPath);
    return win;
  }

  show() {
    if (!this.win) return;
    if (this.win.isMinimized()) this.win.restore();
    this.win.show();
    this.win.focus();
  }

  isVisible() {
    return !!this.win && this.win.isVisible();
  }

  send(channel, data) {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, data);
  }
}

module.exports = { WindowService };
