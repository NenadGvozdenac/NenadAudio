// The "Live" pill in the title bar: number of connected devices and a hover list of all of them.
import { $, esc, icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { devTitle, deviceIcon } from '../domain/audio.js';
import { plural } from '../domain/format.js';
import { batteryColor, KIND_ICON, shortDeviceName } from '../domain/peripherals.js';
import { activeDevices, isDefault, peripherals } from '../state/selectors.js';

function batteryRow(p) {
  const level = p.pct != null
    ? `${p.charging ? `<span class="pop-charge">${icon('Zap', 11)}</span>` : ''}<span class="pop-pct" style="color:${batteryColor(p.pct)}">${p.pct}%</span>`
    : '<span class="pop-tag">n/a</span>';
  return `<div class="pop-row"><span class="pop-icon">${icon(KIND_ICON[p.kind] || 'Bluetooth', 14)}</span><span class="pop-name">${esc(shortDeviceName(p.name))}</span>${level}</div>`;
}

function audioRow(d) {
  const def = isDefault(d);
  return `<div class="pop-row"><span class="pop-icon">${icon(deviceIcon(d), 14)}</span><span class="pop-name">${esc(devTitle(d))}</span>
    <span class="pop-tag ${def ? 'on' : ''}">${d.flow === 'render' ? 'Output' : 'Input'}${def ? ' · active' : ''}</span></div>`;
}

// outputs first, the active one on top of each group
const audioOrder = (a, b) => (a.flow === b.flow ? isDefault(b) - isDefault(a) : a.flow === 'render' ? -1 : 1);

export function renderLivePill() {
  const audio = activeDevices().sort(audioOrder);
  const periphs = peripherals();
  const n = audio.length + periphs.length;
  const live = store.helperRunning && !!store.state;
  $('#live').classList.toggle('on', live);
  $('#live-text').textContent = live ? `Live · ${n} connected ${plural(n, 'device', 'devices')}` : 'Connecting...';
  $('#live-pop').innerHTML = store.state ? `<div class="pop-title">Connected devices</div>
    ${periphs.length ? `<div class="pop-section">${icon('BatteryMedium', 12)} Batteries</div>${periphs.map(batteryRow).join('')}` : ''}
    ${audio.length ? `<div class="pop-section">${icon('AudioLines', 12)} Audio</div>${audio.map(audioRow).join('')}` : ''}` : '';
}
