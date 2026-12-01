// IPC channel names shared by the main process and the renderer bridge.
// src/preload/index.js keeps its own copy (sandboxed preloads cannot require local files);
// keep the two in sync.

module.exports = Object.freeze({
  // renderer -> main, with a reply (ipcRenderer.invoke / ipcMain.handle)
  invoke: Object.freeze({
    INIT: 'app:init',
    EQ_READ: 'eq:read',
    EQ_WRITE: 'eq:write',
    OPEN: 'system:open',
    RELAUNCH_ADMIN: 'system:relaunch-admin',
    SETTINGS_SET: 'settings:set',
    UPDATE_CHECK: 'update:check',
    UPDATE_INSTALL: 'update:install',
  }),
  // renderer -> main, fire and forget (ipcRenderer.send / ipcMain.on)
  command: Object.freeze({
    SET_DEFAULT: 'audio:set-default',
    SET_VOLUME: 'audio:set-volume',
    SET_MUTE: 'audio:set-mute',
    EQ_TEST: 'audio:eq-test',
  }),
  // main -> renderer pushes (webContents.send / ipcRenderer.on)
  event: Object.freeze({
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
  }),
});
