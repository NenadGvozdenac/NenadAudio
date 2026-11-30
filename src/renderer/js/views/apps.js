// Apps: every audio session grouped by device, with its level and volume.
import { esc, icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { devTitle, deviceIcon, sessionName } from '../domain/audio.js';
import { findCatalogByProc } from '../domain/software-catalog.js';
import { devices, isDefault, sessionsOn } from '../state/selectors.js';
import { meterEl } from '../components/meters.js';
import { volumeRow } from '../components/volume.js';
import { sessionTile } from '../components/audio-bits.js';

function appRow(s) {
  const cat = findCatalogByProc(s.proc);
  const meta = [s.proc ? `${s.proc}.exe` : null, s.pid ? `PID ${s.pid}` : null, cat && cat.name !== sessionName(s) ? cat.name : null].filter(Boolean).join(' · ');
  return `<div class="app-row ${s.state === 1 ? '' : 'inactive'}">
    ${sessionTile(s)}
    <div style="min-width:0"><div class="name">${esc(sessionName(s))}</div><div class="meta">${esc(meta || 'Windows')}</div></div>
    <div>${s.state === 1 ? '<span class="chip ok"><span class="pulse-dot"></span>Active</span>' : '<span class="chip">Silent</span>'}</div>
    <div>${meterEl('s' + s.key, 'max', 'sm')}</div>
    ${volumeRow('sess', s)}
  </div>`;
}

function deviceGroup({ d, list }) {
  return `<div class="app-group">
    <div class="app-group-head">${icon(deviceIcon(d), 16)}<strong>${esc(devTitle(d))}</strong><span>${esc(d.iface || '')}</span>
      <span class="chip" style="margin-left:4px">${d.flow === 'render' ? 'Output' : 'Input'}</span>
      ${isDefault(d) ? `<span class="chip accent">${icon('Star', 12)} Default</span>` : ''}</div>
    <div class="app-list">${list.map(appRow).join('')}</div>
  </div>`;
}

export function appsView() {
  const groups = [...devices('render'), ...devices('capture')]
    .map((d) => ({ d, list: sessionsOn(d.key).filter((s) => store.showSilentSessions || s.state === 1) }))
    .filter((g) => g.list.length);
  return `
    <div class="page-head">
      <div><h1>Apps</h1><p>Which app uses which output or input, and how loud it is</p></div>
      <div class="actions">
        <label class="switch"><input type="checkbox" data-toggle="silent-sessions" ${store.showSilentSessions ? 'checked' : ''}><span class="track"></span>Show silent sessions</label>
        <button class="btn" data-action="open" data-target="volume-mixer">${icon('ExternalLink', 15)} Windows mixer</button>
      </div>
    </div>
    ${groups.length ? groups.map(deviceGroup).join('') : '<div class="empty">No app has an audio session right now</div>'}`;
}
