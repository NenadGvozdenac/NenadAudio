// Outputs / Inputs: every audio device with format, connection, effects and the apps using it.
import { esc, icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { busLabel, devTitle, deviceIcon, deviceKindLabel, formatLabel } from '../domain/audio.js';
import { devices, isDefault, sessionsOn } from '../state/selectors.js';
import { meterRows } from '../components/meters.js';
import { volumeRow } from '../components/volume.js';
import { apoChips, enhancementsLabel, sessionChip } from '../components/audio-bits.js';

const STATE_LABEL = { 2: 'Disabled', 8: 'Unplugged' };

function badges(d, def, comm) {
  const list = [];
  if (def) list.push(`<span class="chip accent">${icon('Star', 12)} Default</span>`);
  if (comm) list.push(`<span class="chip accent">${icon('Phone', 12)} Communications</span>`);
  if (d.mute) list.push(`<span class="chip bad">${icon('VolumeX', 12)} Muted</span>`);
  if (d.flow === 'capture' && d.volume < 0.25 && !d.mute) list.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Low level</span>`);
  if (d.flow === 'capture' && !d.monitoring) list.push(`<span class="chip">${icon('EyeOff', 12)} Metering off</span>`);
  return list;
}

function deviceCard(d) {
  const def = isDefault(d, 'console');
  const comm = isDefault(d, 'comm');
  const apps = sessionsOn(d.key).filter((s) => !s.system);
  const chips = badges(d, def, comm);
  const actions = [];
  if (!def) actions.push(`<button class="btn sm" data-action="default" data-role="console" data-id="${esc(d.id)}" title="Set as the default device">${icon('Star', 13)} Set default</button>`);
  if (!comm) actions.push(`<button class="btn sm icon-only" data-action="default" data-role="comm" data-id="${esc(d.id)}" title="Set as the communications device (calls, Discord...)">${icon('Phone', 13)}</button>`);

  return `<div class="card dev-card ${def ? 'is-default' : ''}">
    <div class="card-head">
      <div class="tile" data-glow="d${d.key}">${icon(deviceIcon(d), 22)}</div>
      <div class="titles">
        <h3>${esc(devTitle(d))}</h3>
        <div class="sub">${esc(d.iface || '')}</div>
        ${chips.length ? `<div class="chips" style="margin-top:8px">${chips.join('')}</div>` : ''}
      </div>
      <div class="dev-actions">${actions.join('')}</div>
    </div>
    <div>
      <div class="level-line"><span>Signal level</span><span class="readout" data-db="d${d.key}">-∞ dB</span></div>
      ${meterRows(d)}
    </div>
    ${volumeRow('dev', d)}
    <div class="divider"></div>
    <div class="kv">
      <div><div class="k">Format</div><div class="v">${esc(formatLabel(d))}</div></div>
      <div><div class="k">Connection</div><div class="v">${esc(busLabel(d.bus))}</div></div>
      <div><div class="k">Type</div><div class="v">${esc(deviceKindLabel(d))}</div></div>
      <div><div class="k">Audio enhancements</div><div class="v">${enhancementsLabel(d)}</div></div>
    </div>
    <div><div class="eyebrow">Effects (APO chain)</div><div class="chips">${apoChips(d)}</div></div>
    <div><div class="eyebrow">Apps on this ${d.flow === 'render' ? 'output' : 'input'}</div>
      <div class="mini-apps">${apps.length ? apps.map(sessionChip).join('') : '<span class="muted-text">No app is using this device right now</span>'}</div>
    </div>
  </div>`;
}

function inactiveList(flow) {
  const list = devices(flow, false).filter((d) => d.state !== 1);
  if (!list.length) return '';
  const rows = list
    .sort((a, b) => devTitle(a).localeCompare(devTitle(b)))
    .map((d) => `<div class="inactive-row">${icon(deviceIcon(d), 16)}<span class="name">${esc(devTitle(d))}</span><span>${esc(d.iface || '')}</span><span class="chip" style="margin-left:auto">${STATE_LABEL[d.state] || 'Unavailable'}</span></div>`);
  return `<details style="margin-top:24px">
    <summary class="section-title" style="margin:0 0 12px">${icon('ChevronRight', 14, 'chev')} Inactive devices (${list.length})</summary>
    <div class="inactive-list">${rows.join('')}</div>
  </details>`;
}

export function devicesView(flow) {
  const list = devices(flow).sort((a, b) => isDefault(b) - isDefault(a) || devTitle(a).localeCompare(devTitle(b)));
  const isOut = flow === 'render';
  const monitor = store.state ? store.state.inputMonitor : false;
  const metering = `<label class="switch" title="To get an input level from Windows, the app keeps a stream open on the microphone. That is why the microphone icon shows in the taskbar."><input type="checkbox" data-setting="inputMonitor" ${monitor ? 'checked' : ''}><span class="track"></span>Input level metering</label>`;
  return `
    <div class="page-head">
      <div><h1>${isOut ? 'Outputs' : 'Inputs'}</h1><p>${isOut ? 'All active playback devices, their format, effects and the apps using them' : 'Microphones and other inputs, their levels and the apps recording from them'}</p></div>
      <div class="actions">
        ${isOut ? '' : metering}
        <button class="btn" data-action="open" data-target="${isOut ? 'mmsys' : 'mmsys-rec'}">${icon('ExternalLink', 15)} Sound control panel</button>
      </div>
    </div>
    ${!isOut && monitor ? `<div class="notice info" style="margin:0 0 18px">${icon('Info', 16)}<div>While metering is on, Windows shows that Nenad Utility is using the microphone. No audio is recorded or saved; it is only used to display the level.</div></div>` : ''}
    ${list.length ? `<div class="grid two">${list.map(deviceCard).join('')}</div>` : `<div class="empty">No active ${isOut ? 'outputs' : 'inputs'}</div>`}
    ${inactiveList(flow)}`;
}
