// Electron entry point: profile selection, single instance and app lifecycle.
const path = require('path');
const { app, ipcMain } = require('electron');
const config = require('./config');
const { createApplication } = require('./application');
const { registerIpc } = require('./ipc');

// Screenshot runs and the dev build use their own profile, so they run next to the installed app.
if (config.SHOTS_DIR) app.setPath('userData', path.join(config.SHOTS_DIR, 'profile'));
else if (config.DEV) app.setPath('userData', path.join(app.getPath('appData'), 'NenadUtility-dev'));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let application = null;

  app.on('second-instance', () => application && application.window.show());

  app.whenReady().then(() => {
    application = createApplication();
    registerIpc(ipcMain, application);
    application.start();

    if (config.DEV) require('./dev/devtools').attach(application.window, config.paths.renderer);
    if (config.SHOTS_DIR) require('./dev/capture').captureViews(application.window, config.SHOTS_DIR, { eqTest: config.SHOTS_EQTEST, eqEdit: config.SHOTS_EQEDIT && config.EQAPO_CONFIG_DIR });
  });

  app.on('before-quit', () => application && application.stop());
  app.on('window-all-closed', () => app.quit());
}
