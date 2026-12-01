// Settings: startup, tray and audio options.
import { esc, icon } from '../core/dom.js';
import { store } from '../core/store.js';

function settingRow(key, iconName, title, desc, checked, disabled = false, note = '') {
  return `<div class="setting-row ${disabled ? 'disabled' : ''}">
    <div class="tile">${icon(iconName, 20)}</div>
    <div class="setting-text"><b>${title}</b><p>${desc}</p>${note ? `<p class="setting-note">${note}</p>` : ''}</div>
    <label class="switch"><input type="checkbox" data-setting="${key}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="track"></span></label>
  </div>`;
}

function updateStatus(u, s) {
  switch (u.state) {
    case 'disabled': return s.dev ? 'Updates are off in the development build.' : 'The portable build does not update itself; use the installer.';
    case 'checking': return 'Checking for updates...';
    case 'current': return `You have the latest version (v${esc(u.current)}).`;
    case 'downloading': return `Downloading version ${esc(u.version)}... ${u.percent || 0}%`;
    case 'ready': return `Version ${esc(u.version)} is downloaded and ready to install.`;
    case 'error': return `Could not check for updates: ${esc(u.error || 'unknown error')}`;
    default: return 'Updates are checked when the app starts and every few hours.';
  }
}

function updateRow(s) {
  const u = store.update || { state: 'disabled' };
  const busy = ['disabled', 'checking', 'downloading'].includes(u.state);
  const button = u.state === 'ready'
    ? `<button class="btn sm primary" data-action="update-now">${icon('RefreshCw', 13)} Restart and update</button>`
    : `<button class="btn sm" data-action="update-check" ${busy ? 'disabled' : ''}>${icon('RefreshCw', 13)} Check for updates</button>`;
  return `<div class="setting-row">
    <div class="tile">${icon('Download', 20)}</div>
    <div class="setting-text"><b>Automatic updates</b><p>New versions are downloaded from GitHub in the background and installed with a restart. ${updateStatus(u, s)}</p></div>
    ${button}
  </div>`;
}

const section = (title, body, first = false) => `
  <div class="section-title" ${first ? 'style="margin-top:0"' : ''}>${title}</div>
  <div class="card settings-card">${body}</div>`;

export function settingsView() {
  const s = store.settings || {};
  const monitor = store.state ? store.state.inputMonitor : !!s.inputMonitor;
  return `
    <div class="page-head">
      <div><h1>Settings</h1><p>How Nenad Utility starts and runs</p></div>
    </div>
    ${section('Startup', `
      ${settingRow('openAtLogin', 'Power', 'Start with Windows', 'Open Nenad Utility automatically when you sign in to Windows.', s.openAtLogin, false,
        s.dev ? 'Development build: this registers the dev version (electron.exe). Use the installed app for everyday use.' : '')}
      ${settingRow('startHidden', 'EyeOff', 'Start hidden in the tray', 'When started with Windows, stay in the tray instead of opening the window. Needs "Keep running in the tray".', s.startHidden, !s.tray)}`, true)}
    ${section('Window', settingRow('tray', 'PanelBottom', 'Keep running in the tray', 'Closing the window hides it to the tray next to the clock. Click the tray icon to open it again, right-click it to quit. Hover it to see battery levels.', s.tray))}
    ${section('Audio', settingRow('inputMonitor', 'Mic', 'Input level metering', 'Show the live microphone level. While this is on, Windows shows the microphone as in use. Nothing is recorded.', monitor))}
    ${section('Updates', updateRow(s))}
    ${section('About', `
      <div class="setting-row">
        <div class="tile">${icon('Info', 20)}</div>
        <div class="setting-text"><b>Nenad Utility ${s.version ? 'v' + esc(s.version) : ''}</b><p>Audio devices, effects and battery levels for Windows.</p></div>
      </div>`)}`;
}
