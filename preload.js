const { contextBridge, ipcRenderer } = require('electron');

const CHANNELS = ['audio:state', 'audio:meters', 'audio:icon', 'audio:inv', 'audio:helper', 'audio:eqtest', 'eq:changed', 'periph:bt', 'periph:ghub', 'periph:estimates'];

contextBridge.exposeInMainWorld('audio', {
  init: () => ipcRenderer.invoke('audio:init'),
  cmd: (command) => ipcRenderer.send('audio:cmd', String(command)),
  on: (channel, fn) => {
    if (!CHANNELS.includes(channel)) return;
    ipcRenderer.on(channel, (_event, data) => fn(data));
  },
  readEq: () => ipcRenderer.invoke('eq:get'),
  open: (target) => ipcRenderer.invoke('app:open', String(target)),
  relaunchAsAdmin: () => ipcRenderer.invoke('app:admin'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', String(key), value),
});
