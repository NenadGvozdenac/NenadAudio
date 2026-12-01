// Bridge between the sandboxed renderer and the main process: window.api.
// Channel names mirror src/shared/channels.js (sandboxed preloads cannot require local files).
const { contextBridge, ipcRenderer } = require('electron');

const EVENTS = [
  'audio:state',
  'audio:meters',
  'audio:icon',
  'audio:inventory',
  'audio:helper',
  'audio:eq-test-result',
  'eq:changed',
  'batteries:bluetooth',
  'batteries:ghub',
  'batteries:estimates',
  'batteries:phone-link',
  'update:status',
];

contextBridge.exposeInMainWorld('api', {
  init: () => ipcRenderer.invoke('app:init'),

  on(channel, listener) {
    if (!EVENTS.includes(channel)) throw new Error(`unknown event channel: ${channel}`);
    ipcRenderer.on(channel, (_event, data) => listener(data));
  },

  audio: {
    setDefault: (role, deviceId) => ipcRenderer.send('audio:set-default', role, deviceId),
    setVolume: (target, key, level) => ipcRenderer.send('audio:set-volume', target, key, level),
    setMute: (target, key, muted) => ipcRenderer.send('audio:set-mute', target, key, muted),
    runEqTest: (deviceKey, f1, f2) => ipcRenderer.send('audio:eq-test', deviceKey, f1, f2),
  },

  eq: {
    read: () => ipcRenderer.invoke('eq:read'),
    write: (edit) => ipcRenderer.invoke('eq:write', edit),
  },

  system: {
    open: (target) => ipcRenderer.invoke('system:open', String(target)),
    relaunchAsAdmin: () => ipcRenderer.invoke('system:relaunch-admin'),
  },

  settings: {
    set: (key, value) => ipcRenderer.invoke('settings:set', String(key), value),
  },

  update: {
    check: () => ipcRenderer.invoke('update:check'),
    install: () => ipcRenderer.invoke('update:install'),
  },
});
