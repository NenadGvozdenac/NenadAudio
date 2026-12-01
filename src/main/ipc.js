// Maps IPC channels from the renderer to application services.
const { invoke, command } = require('../shared/channels');

function registerIpc(ipcMain, appCore) {
  const { helper, eqapo, launcher, settingsController, updater } = appCore;

  ipcMain.handle(invoke.INIT, () => appCore.snapshot());
  ipcMain.handle(invoke.EQ_READ, () => eqapo.read());
  ipcMain.handle(invoke.EQ_WRITE, (_e, edit) => eqapo.write(edit));
  ipcMain.handle(invoke.OPEN, (_e, target) => launcher.open(String(target)));
  ipcMain.handle(invoke.RELAUNCH_ADMIN, () => launcher.relaunchAsAdmin());
  ipcMain.handle(invoke.SETTINGS_SET, (_e, key, value) => settingsController.set(String(key), value));
  ipcMain.handle(invoke.UPDATE_CHECK, () => updater.check());
  ipcMain.handle(invoke.UPDATE_INSTALL, () => updater.install());

  ipcMain.on(command.SET_DEFAULT, (_e, role, deviceId) => helper.setDefaultDevice(String(role), String(deviceId)));
  ipcMain.on(command.SET_VOLUME, (_e, target, key, level) => helper.setVolume(target, key, level));
  ipcMain.on(command.SET_MUTE, (_e, target, key, muted) => helper.setMute(target, key, !!muted));
  ipcMain.on(command.EQ_TEST, (_e, deviceKey, f1, f2) => helper.runEqTest(deviceKey, f1, f2));
}

module.exports = { registerIpc };
