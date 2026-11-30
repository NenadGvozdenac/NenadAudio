// "How audio reaches the active output": sources -> Windows audio engine -> APO effects -> hardware.
import { esc, icon } from '../../core/dom.js';
import { devTitle, deviceIcon, formatLabel, sessionName } from '../../domain/audio.js';
import { SLOT_INFO } from '../../domain/apo.js';
import { plural } from '../../domain/format.js';
import { apoChainOf, eqLoaded, sessionsOn } from '../../state/selectors.js';
import { sessionAvatar } from '../../components/audio-bits.js';

function sourcesNode(d) {
  const apps = sessionsOn(d.key).filter((s) => !s.system);
  const playing = apps.filter((s) => s.state === 1);
  const stack = apps.slice(0, 7).map(sessionAvatar).join('');
  return `<div class="node">
    <div class="k">${icon('AppWindow', 12)} Sources</div>
    <div class="t">${playing.length} ${plural(playing.length, 'app playing', 'apps playing')}</div>
    <div class="app-stack">${stack || '<span class="muted-text">No open sessions</span>'}</div>
    <div class="d">${esc(playing.map(sessionName).slice(0, 3).join(', ')) || 'Currently silent'}</div>
  </div>`;
}

function engineNode(d) {
  return `<div class="node">
    <div class="k">${icon('Combine', 12)} Windows audio engine</div>
    <div class="t">Shared mode</div>
    <div class="d">All apps are mixed in 32-bit float at ${d.rate ? d.rate / 1000 + ' kHz' : '-'}</div>
  </div>`;
}

function effectsNode(d) {
  const chain = apoChainOf(d);
  const applied = chain.filter((a) => !a.ignored);
  const items = chain.map((a) => {
    const slot = SLOT_INFO[a.slot] ? SLOT_INFO[a.slot][0] : a.slot;
    let why = '';
    if (a.ignored) why = d.sysFxDisabled === 1 ? 'enhancements off' : 'not loaded';
    else if (a.cls === 'eq' && eqLoaded() === true) why = 'verified';
    return `<div class="apo-item ${a.cls} ${a.ignored ? 'ignored' : ''}" title="${esc(slot)}${a.composite ? ', composite slot' : ''}\n${esc(a.name || '')}\n${esc(a.dll || '')}">
      <span class="slot">${a.slot}${a.composite ? '+' : ''}</span><span class="nm">${esc(a.vendor)}</span>${why ? `<span class="why">${why}</span>` : ''}</div>`;
  });
  return `<div class="node wide ${applied.some((a) => a.cls === 'eq') ? 'eq' : ''}">
    <div class="k">${icon('Sparkles', 12)} Effects (APO)</div>
    <div class="t">${chain.length ? `${applied.length} of ${chain.length} applied` : 'No effects'}</div>
    ${chain.length ? `<div class="apo-list">${items.join('')}</div>` : '<div class="d">Audio goes straight to the driver</div>'}
  </div>`;
}

function hardwareNode(d) {
  return `<div class="node out">
    <div class="k">${icon(deviceIcon(d), 12)} Hardware</div>
    <div class="t">${esc(devTitle(d))}</div>
    <div class="d">${esc(d.iface || '')}<br>${esc(formatLabel(d))}</div>
  </div>`;
}

export function signalChain(d) {
  if (!d) return '<div class="empty">No active output</div>';
  const link = `<div class="link">${icon('ChevronRight', 16)}</div>`;
  return `<div class="chain">${[sourcesNode(d), engineNode(d), effectsNode(d), hardwareNode(d)].join(link)}</div>`;
}
