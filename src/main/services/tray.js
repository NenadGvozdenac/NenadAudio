// Tray icon next to the clock: open the window, quit, and battery levels in the tooltip.
const { Tray, Menu, nativeImage } = require('electron');

class TrayService {
  constructor({ iconPath, appName, onOpen, onQuit }) {
    this.iconPath = iconPath;
    this.appName = appName;
    this.onOpen = onOpen;
    this.onQuit = onQuit;
    this.tray = null;
    this.tooltip = appName;
  }

  get enabled() {
    return !!this.tray;
  }

  setEnabled(on) {
    if (on && !this.tray) this.create();
    else if (!on && this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }

  setTooltip(text) {
    // Windows limits tray tooltips to 127 characters
    this.tooltip = text.length > 127 ? text.slice(0, 124) + '...' : text;
    if (this.tray) this.tray.setToolTip(this.tooltip);
  }

  create() {
    const icon = nativeImage.createFromPath(this.iconPath).resize({ width: 16, height: 16 });
    this.tray = new Tray(icon);
    this.tray.setContextMenu(Menu.buildFromTemplate([
      { label: `Open ${this.appName}`, click: this.onOpen },
      { type: 'separator' },
      { label: 'Quit', click: this.onQuit },
    ]));
    this.tray.on('click', this.onOpen);
    this.tray.on('double-click', this.onOpen);
    this.tray.setToolTip(this.tooltip);
  }

  dispose() {
    this.setEnabled(false);
  }
}

module.exports = { TrayService };
