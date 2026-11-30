const { app, BrowserWindow, ipcMain, shell, screen, Tray, Menu, nativeImage } = require('electron');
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
let settings = { inputMonitor: false, tray: false, startHidden: false };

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
        for (const d of msg.devices || []) recordBattery('b:' + d.id, d.battery, !!d.charging);
        send('periph:bt', msg);
        send('periph:estimates', batteryEstimates());
        if (tray) tray.setToolTip(trayTooltip());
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

// ------------------------------------------------------------------ battery time-left estimates
// Only Logitech G HUB reports time left. For other devices the app learns the discharge rate:
// it keeps (time, percent) samples of the current discharge session per device, persisted in
// userData so the estimate survives restarts, and fits a line through them.

const MIN_SPAN_H = 0.5; // need at least 30 minutes of data
const MIN_DROP = 2; // and at least a 2 % drop
let batteryHistory = null;
let historySaveTimer = null;

const historyFile = () => path.join(app.getPath('userData'), 'battery-history.json');

function loadHistory() {
  if (batteryHistory) return;
  try {
    batteryHistory = JSON.parse(fs.readFileSync(historyFile(), 'utf8'));
  } catch {
    batteryHistory = {};
  }
}

function saveHistorySoon() {
  if (historySaveTimer) return;
  historySaveTimer = setTimeout(() => {
    historySaveTimer = null;
    try {
      fs.mkdirSync(path.dirname(historyFile()), { recursive: true });
      fs.writeFileSync(historyFile(), JSON.stringify(batteryHistory));
    } catch (err) {
      console.warn('battery history save failed', err);
    }
  }, 60000);
}

function recordBattery(key, pct, charging) {
  if (typeof pct !== 'number') return;
  loadHistory();
  const now = Date.now();
  let h = batteryHistory[key];
  const last = h && h.samples[h.samples.length - 1];
  // a charge (or a higher reading than before) starts a new discharge session
  if (!h || charging || (last && pct > last.p + 1)) {
    batteryHistory[key] = h = { samples: charging ? [] : [{ t: now, p: pct }] };
    saveHistorySoon();
    return;
  }
  if (!last || last.p !== pct || now - last.t > 10 * 60000) {
    h.samples.push({ t: now, p: pct });
    const cutoff = now - 7 * 24 * 3600000;
    h.samples = h.samples.filter((s) => s.t >= cutoff).slice(-500);
    saveHistorySoon();
  }
}

// { key: { hours, basisHours } } for devices with enough data, { key: { learning: true } } otherwise
function batteryEstimates() {
  loadHistory();
  const out = {};
  for (const [key, h] of Object.entries(batteryHistory)) {
    const s = h.samples;
    if (!s || !s.length) continue;
    const span = (s[s.length - 1].t - s[0].t) / 3600000;
    const drop = s[0].p - s[s.length - 1].p;
    if (s.length < 2 || span < MIN_SPAN_H || drop < MIN_DROP) {
      out[key] = { learning: true };
      continue;
    }
    // least-squares slope in % per hour
    const xs = s.map((x) => (x.t - s[0].t) / 3600000);
    const ys = s.map((x) => x.p);
    const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
    const my = ys.reduce((a, b) => a + b, 0) / ys.length;
    let num = 0, den = 0;
    for (let i = 0; i < xs.length; i++) {
      num += (xs[i] - mx) * (ys[i] - my);
      den += (xs[i] - mx) ** 2;
    }
    const slope = den ? num / den : 0;
    if (slope >= -0.01) {
      out[key] = { learning: true };
      continue;
    }
    out[key] = { hours: s[s.length - 1].p / -slope, basisHours: span };
  }
  return out;
}

const ghub = { connected: false, devices: {} };
let ghubSocket = null;
let ghubPoll = null;

function ghubPublish() {
  if (tray) tray.setToolTip(trayTooltip());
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
          state: d.state || '',
          connection: d.connectionType || '',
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
  // Started by Windows at login with "start hidden" on: stay in the tray until opened.
  const startHidden = process.argv.includes('--hidden') && settings.tray;
  win.once('ready-to-show', () => {
    if (!startHidden) win.show();
  });
  win.on('close', (e) => {
    if (settings.tray && !quitting) {
      e.preventDefault();
      win.hide();
    }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  if (DEV) enableDevTools();
  if (process.env.NENAD_SHOTS) captureViews(process.env.NENAD_SHOTS);
}

// ------------------------------------------------------------------ tray and start with Windows

let tray = null;

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function trayTooltip() {
  const lines = ['Nenad Utility'];
  for (const d of Object.values(ghub.devices)) {
    if (typeof d.percentage === 'number') lines.push(`${d.name.replace(/ (Wireless|Gaming).*$/i, '')}: ${d.percentage}%`);
  }
  for (const d of (lastBt && lastBt.devices) || []) {
    lines.push(`${d.name.replace(/\s+(Hands-Free( HF| AG)?|Wireless Controller)$/i, '')}: ${d.battery}%`);
  }
  let text = lines.join('\n');
  if (text.length > 127) text = text.slice(0, 124) + '...';
  return text;
}

function updateTray() {
  if (settings.tray && !tray) {
    const icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png')).resize({ width: 16, height: 16 });
    tray = new Tray(icon);
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Nenad Utility', click: showWindow },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]));
    tray.on('click', showWindow);
    tray.on('double-click', showWindow);
  } else if (!settings.tray && tray) {
    tray.destroy();
    tray = null;
    if (win && !win.isVisible()) showWindow();
  }
  if (tray) tray.setToolTip(trayTooltip());
}

// Windows login item. In development it registers electron.exe with the app folder as argument.
function loginItemOptions(openAtLogin) {
  const args = settings.startHidden ? ['--hidden'] : [];
  if (app.isPackaged) return { openAtLogin, path: process.execPath, args };
  return { openAtLogin, path: process.execPath, args: [app.getAppPath(), ...args] };
}

function publicSettings() {
  const login = app.getLoginItemSettings(loginItemOptions(false));
  return { ...settings, openAtLogin: !!login.openAtLogin, version: app.getVersion(), dev: !app.isPackaged };
}

// Development aid: NENAD_SHOTS=<dir> saves a screenshot of every view and quits.
async function captureViews(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await new Promise((r) => win.webContents.once('did-finish-load', r));
  await wait(5000);
  for (const view of ['overview', 'batteries', 'outputs', 'inputs', 'apps', 'software', 'settings']) {
    await win.webContents.executeJavaScript(`go('${view}')`);
    await wait(2500);
    // wait for two frames so the capture shows the new view
    // (with a timeout: Chromium pauses frames while the window is covered)
    await win.webContents.executeJavaScript('Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 500))])');
    const img = await win.webContents.capturePage();
    fs.writeFileSync(path.join(dir, `${view}.png`), img.toPNG());
    const full = await win.webContents.executeJavaScript(`document.getElementById('view').scrollHeight`);
    if (full > 900) {
      await win.webContents.executeJavaScript(`document.getElementById('view').scrollTop = 99999`);
      await wait(600);
      fs.writeFileSync(path.join(dir, `${view}-bottom.png`), (await win.webContents.capturePage()).toPNG());
    }
  }
  // the hover list of the "Live" pill, forced open
  await win.webContents.executeJavaScript(`go('overview'); document.getElementById('live-pop').style.cssText = 'opacity:1;transform:none'`);
  await wait(1500);
  fs.writeFileSync(path.join(dir, 'live-popover.png'), (await win.webContents.capturePage()).toPNG());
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
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    loadSettings();

    ipcMain.handle('audio:init', () => ({
      state: lastState,
      inv: lastInv,
      icons,
      settings: publicSettings(),
      helperRunning: !!helper,
      bt: lastBt,
      ghub: { connected: ghub.connected, devices: Object.values(ghub.devices) },
      estimates: batteryEstimates(),
    }));
    ipcMain.on('audio:cmd', (_e, command) => helperCmd(command));
    ipcMain.handle('eq:get', () => readEqApo(lastState && lastState.eqapo && lastState.eqapo.configPath));
    ipcMain.handle('app:open', (_e, target) => {
      const r = openTarget(target);
      return r !== false;
    });
    ipcMain.handle('app:admin', () => relaunchAsAdmin());
    ipcMain.handle('settings:set', (_e, key, value) => {
      const on = !!value;
      if (key === 'inputMonitor') {
        settings.inputMonitor = on;
        helperCmd(`inputmon ${on ? 1 : 0}`);
      } else if (key === 'tray') {
        settings.tray = on;
        updateTray();
      } else if (key === 'startHidden') {
        settings.startHidden = on;
        // re-register the login item so its arguments match
        if (app.getLoginItemSettings(loginItemOptions(false)).openAtLogin) app.setLoginItemSettings(loginItemOptions(true));
      } else if (key === 'openAtLogin') {
        app.setLoginItemSettings(loginItemOptions(on));
      }
      saveSettings();
      return publicSettings();
    });

    startHelper();
    startGhub();
    createWindow();
    updateTray();
  });

  app.on('before-quit', () => {
    quitting = true;
    if (helper) helper.kill();
    if (batteryHistory) {
      try {
        fs.writeFileSync(historyFile(), JSON.stringify(batteryHistory));
      } catch {
        /* best effort */
      }
    }
  });
  app.on('window-all-closed', () => app.quit());
}
