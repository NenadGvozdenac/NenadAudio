const { app, BrowserWindow, ipcMain, shell, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn, execFile } = require('child_process');
const { readEqApo } = require('./lib/eqapo');

let win = null;
let helper = null;
let quitting = false;
let lastState = null;
let lastInv = null;
const icons = {};
let eqWatcher = null;
let eqWatchedDir = null;
let eqDebounce = null;

// ------------------------------------------------------------------ settings

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { inputMonitor: false };

function loadSettings() {
  try {
    settings = { ...settings, ...JSON.parse(fs.readFileSync(settingsFile(), 'utf8')) };
  } catch {
    /* first run */
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true });
    fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2));
  } catch (err) {
    console.warn('settings save failed', err);
  }
}

// ------------------------------------------------------------------ helper process

function helperPath() {
  return app.isPackaged ? path.join(process.resourcesPath, 'AudioHelper.exe') : path.join(__dirname, 'native', 'AudioHelper.exe');
}

function send(channel, data) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, data);
}

function startHelper() {
  const args = settings.inputMonitor ? [] : ['--no-input-monitor'];
  helper = spawn(helperPath(), args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  send('audio:helper', { running: true });

  const rl = readline.createInterface({ input: helper.stdout });
  rl.on('line', (line) => {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    switch (msg.t) {
      case 'state':
        lastState = msg;
        send('audio:state', msg);
        watchEq(msg.eqapo && msg.eqapo.configPath);
        break;
      case 'm':
        send('audio:meters', msg);
        break;
      case 'icon':
        icons[msg.path] = msg.png;
        send('audio:icon', msg);
        break;
      case 'inv':
        lastInv = msg;
        send('audio:inv', msg);
        break;
      case 'eqtest':
        send('audio:eqtest', msg);
        break;
      case 'bt':
        lastBt = msg;
        send('periph:bt', msg);
        break;
      case 'error':
        console.warn('[helper]', msg.msg);
        break;
    }
  });
  helper.stderr.on('data', (d) => console.warn('[helper stderr]', d.toString()));
  helper.on('error', (err) => console.error('helper failed to start', err));
  helper.on('exit', (code) => {
    helper = null;
    send('audio:helper', { running: false, code });
    if (!quitting) setTimeout(startHelper, 1500);
  });
}

const CMD_RE = /^(refresh|inputmon [01]|default (all|console|comm) \{[0-9.]+\}\.\{[0-9a-fA-F-]+\}|(vol|svol) \d+ [0-9.]+|(mute|smute) \d+ [01]|eqtest \d+ [0-9.]+ [0-9.]+)$/;

function helperCmd(command) {
  if (!CMD_RE.test(command)) return;
  if (helper && helper.stdin.writable) helper.stdin.write(command + '\n');
}

// ------------------------------------------------------------------ Logitech G HUB batteries
// G HUB runs a local websocket (ws://localhost:9010) that its own UI uses. Battery state of
// Logitech wireless devices is read from there; nothing is changed on the devices.

let lastBt = null;
const ghub = { connected: false, devices: {} };
let ghubSocket = null;
let ghubPoll = null;

function ghubPublish() {
  send('periph:ghub', { connected: ghub.connected, devices: Object.values(ghub.devices) });
}

function ghubSend(verb, p) {
  if (ghubSocket && ghubSocket.readyState === 1) ghubSocket.send(JSON.stringify({ msgId: '', verb, path: p }));
}

function ghubRefresh() {
  ghubSend('GET', '/devices/list');
}

function startGhub() {
  if (quitting) return;
  let ws;
  try {
    ws = new WebSocket('ws://localhost:9010', { protocols: ['json'], headers: { Origin: 'file://' } });
  } catch {
    setTimeout(startGhub, 15000);
    return;
  }
  ghubSocket = ws;
  ws.onopen = () => {
    ghub.connected = true;
    ghubSend('SUBSCRIBE', '/battery/state/changed');
    ghubSend('SUBSCRIBE', '/devices/state/changed');
    ghubRefresh();
    clearInterval(ghubPoll);
    ghubPoll = setInterval(ghubRefresh, 60000);
    ghubPublish();
  };
  ws.onmessage = (e) => {
    let m;
    try {
      m = JSON.parse(e.data);
    } catch {
      return;
    }
    const payload = m.payload || {};
    if (m.path === '/devices/list') {
      const infos = payload.deviceInfos || [];
      const ids = new Set();
      for (const d of infos) {
        ids.add(d.id);
        const prev = ghub.devices[d.id] || {};
        ghub.devices[d.id] = {
          ...prev,
          id: d.id,
          name: d.extendedDisplayName || d.displayName || d.id,
          type: d.deviceType || '',
          hasBattery: !!(d.capabilities && d.capabilities.hasBatteryStatus),
        };
        if (ghub.devices[d.id].hasBattery) ghubSend('GET', `/battery/${d.id}/state`);
      }
      for (const id of Object.keys(ghub.devices)) if (!ids.has(id)) delete ghub.devices[id];
      ghubPublish();
    } else if (m.path === '/devices/state/changed') {
      ghubRefresh();
    } else if (/^\/battery\//.test(m.path) && payload.deviceId) {
      const d = ghub.devices[payload.deviceId] || { id: payload.deviceId, name: payload.deviceId, hasBattery: true };
      ghub.devices[payload.deviceId] = {
        ...d,
        percentage: payload.percentage,
        charging: !!payload.charging,
        fullyCharged: !!payload.fullyCharged,
        critical: !!payload.criticalLevel,
        hoursLeft: typeof payload.mileage === 'number' ? payload.mileage : null,
        updated: Date.now(),
      };
      ghubPublish();
    }
  };
  ws.onerror = () => {};
  ws.onclose = () => {
    ghub.connected = false;
    ghubSocket = null;
    clearInterval(ghubPoll);
    ghubPublish();
    if (!quitting) setTimeout(startGhub, 15000);
  };
}

// ------------------------------------------------------------------ Equalizer APO config

function watchEq(dir) {
  if (!dir || dir === eqWatchedDir) return;
  if (eqWatcher) eqWatcher.close();
  eqWatchedDir = dir;
  try {
    eqWatcher = fs.watch(dir, { recursive: true }, () => {
      clearTimeout(eqDebounce);
      eqDebounce = setTimeout(() => send('eq:changed', readEqApo(dir)), 250);
    });
  } catch (err) {
    console.warn('cannot watch EqualizerAPO config', err);
  }
}

// ------------------------------------------------------------------ external launchers

function appxFamily(prefix) {
  if (!lastInv) return null;
  const full = lastInv.appx.find((n) => n.toLowerCase().startsWith(prefix.toLowerCase() + '_'));
  if (!full) return null;
  const parts = full.split('_');
  return `${parts[0]}_${parts[parts.length - 1]}`;
}

function openTarget(target) {
  const eq = lastState && lastState.eqapo;
  switch (target) {
    case 'sound-settings':
      return shell.openExternal('ms-settings:sound');
    case 'bluetooth':
      return shell.openExternal('ms-settings:bluetooth');
    case 'volume-mixer':
      return shell.openExternal('ms-settings:apps-volume');
    case 'mmsys':
      return spawn('control.exe', ['mmsys.cpl'], { detached: true, stdio: 'ignore' }).unref();
    case 'mmsys-rec':
      return spawn('rundll32.exe', ['shell32.dll,Control_RunDLL', 'mmsys.cpl,,1'], { detached: true, stdio: 'ignore' }).unref();
    case 'eq-editor':
    case 'eq-configurator': {
      if (!eq || !eq.installPath) return false;
      const exe = path.join(eq.installPath, target === 'eq-editor' ? 'Editor.exe' : 'DeviceSelector.exe');
      if (!fs.existsSync(exe)) return false;
      return shell.openPath(exe);
    }
    case 'eq-folder':
      return eq && eq.configPath ? shell.openPath(eq.configPath) : false;
    case 'realtek': {
      const fam = appxFamily('RealtekSemiconductorCorp.RealtekAudioControl');
      if (!fam) return false;
      return spawn('explorer.exe', [`shell:AppsFolder\\${fam}!App`], { detached: true, stdio: 'ignore' }).unref();
    }
    default:
      return false;
  }
}

function relaunchAsAdmin() {
  return new Promise((resolve) => {
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    const args = app.isPackaged ? '' : ` -ArgumentList '"${app.getAppPath()}"'`;
    execFile('powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath '${exe}' -Verb RunAs${args}`], (err) => {
      if (err) return resolve(false);
      resolve(true);
      setTimeout(() => app.quit(), 300);
    });
  });
}

// ------------------------------------------------------------------ development mode
// npm run dev sets NENAD_DEV: the renderer reloads itself when files in renderer/ change,
// F12 toggles DevTools and Ctrl+R reloads. scripts/dev.js restarts the whole app for other files.

const DEV = !!process.env.NENAD_DEV;

function enableDevTools() {
  let timer = null;
  fs.watch(path.join(__dirname, 'renderer'), { recursive: true }, (_e, file) => {
    if (file && /vendor[\\/]/.test(file)) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (win && !win.isDestroyed()) {
        console.log(`[dev] ${file} changed, reloading window`);
        win.webContents.reloadIgnoringCache();
      }
    }, 150);
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') {
      win.webContents.toggleDevTools();
      event.preventDefault();
    } else if (input.control && input.key.toLowerCase() === 'r') {
      win.webContents.reloadIgnoringCache();
      event.preventDefault();
    }
  });
}

// ------------------------------------------------------------------ window

function createWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  win = new BrowserWindow({
    width: Math.min(1680, Math.round(area.width * 0.92)),
    height: Math.min(1050, Math.round(area.height * 0.92)),
    minWidth: 1100,
    minHeight: 720,
    center: true,
    show: false,
    backgroundColor: '#0a0c11',
    title: DEV ? 'Nenad Utility (dev)' : 'Nenad Utility',
    icon: path.join(__dirname, 'build', 'icon.png'),
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0a0c11', symbolColor: '#9aa4b2', height: 44 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (DEV) enableDevTools();
  if (process.env.NENAD_SHOTS) captureViews(process.env.NENAD_SHOTS);
}

// Development aid: NENAD_SHOTS=<dir> saves a screenshot of every view and quits.
async function captureViews(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(5000);
  for (const view of ['overview', 'outputs', 'inputs', 'apps', 'software', 'batteries']) {
    await win.webContents.executeJavaScript(`go('${view}')`);
    await wait(2500);
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(dir, `${view}.png`), img.toPNG());
    const full = await win.webContents.executeJavaScript(`document.getElementById('view').scrollHeight`);
    if (full > 900) {
      await win.webContents.executeJavaScript(`document.getElementById('view').scrollTop = 99999`);
      await wait(600);
      fs.writeFileSync(path.join(dir, `${view}-bottom.png`), (await win.webContents.capturePage()).toPNG());
    }
  }
  if (process.env.NENAD_SHOTS_EQTEST) {
    await win.webContents.executeJavaScript(`go('software'); runEqTest(defaultDev('render').key)`);
    await wait(5000);
    fs.writeFileSync(path.join(dir, 'eqtest.png'), (await win.webContents.capturePage()).toPNG());
  }
  app.quit();
}

// Screenshot runs use their own profile so they work while the normal app is open.
if (process.env.NENAD_SHOTS) app.setPath('userData', path.join(process.env.NENAD_SHOTS, 'profile'));
// The dev build gets its own profile so it can run next to the installed app.
else if (DEV) app.setPath('userData', path.join(app.getPath('appData'), 'NenadUtility-dev'));

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(() => {
    loadSettings();

    ipcMain.handle('audio:init', () => ({
      state: lastState,
      inv: lastInv,
      icons,
      settings,
      helperRunning: !!helper,
      bt: lastBt,
      ghub: { connected: ghub.connected, devices: Object.values(ghub.devices) },
    }));
    ipcMain.on('audio:cmd', (_e, command) => helperCmd(command));
    ipcMain.handle('eq:get', () => readEqApo(lastState && lastState.eqapo && lastState.eqapo.configPath));
    ipcMain.handle('app:open', (_e, target) => {
      const r = openTarget(target);
      return r !== false;
    });
    ipcMain.handle('app:admin', () => relaunchAsAdmin());
    ipcMain.handle('settings:set', (_e, key, value) => {
      if (key === 'inputMonitor') {
        settings.inputMonitor = !!value;
        helperCmd(`inputmon ${value ? 1 : 0}`);
      }
      saveSettings();
      return settings;
    });

    startHelper();
    startGhub();
    createWindow();
  });

  app.on('before-quit', () => {
    quitting = true;
    if (helper) helper.kill();
  });
  app.on('window-all-closed', () => app.quit());
}
