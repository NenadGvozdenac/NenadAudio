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
    ${section('About', `
      <div class="setting-row">
        <div class="tile">${icon('Info', 20)}</div>
        <div class="setting-text"><b>Nenad Utility ${s.version ? 'v' + esc(s.version) : ''}</b><p>Audio devices, effects and battery levels for Windows.</p></div>
      </div>`)}`;
}
