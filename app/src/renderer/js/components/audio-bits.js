// Small pieces shared by audio views: app icons, APO chips, enhancement state.
import { esc, icon } from '../core/dom.js';
import { sessionName } from '../domain/audio.js';
import { apoChainOf, iconFor } from '../state/selectors.js';

export function sessionTile(s) {
  if (s.system) return `<div class="tile muted">${icon('Bell', 20)}</div>`;
  const png = iconFor(s.path);
  if (png) return `<div class="tile muted"><img src="data:image/png;base64,${png}" alt=""></div>`;
  return `<div class="tile muted letter">${esc(sessionName(s).charAt(0).toUpperCase())}</div>`;
}

export function sessionChip(s) {
  const png = iconFor(s.path);
  const img = png ? `<img src="data:image/png;base64,${png}" alt="">` : `<span class="ph">${esc(sessionName(s).charAt(0))}</span>`;
  return `<span class="mini-app ${s.state === 1 ? 'active' : ''}" title="${s.state === 1 ? 'Currently playing / recording' : 'Session open, currently silent'}">${img}${esc(sessionName(s))}</span>`;
}

export function sessionAvatar(s) {
  const png = iconFor(s.path);
  return `<span class="mini" title="${esc(sessionName(s))}">${png ? `<img src="data:image/png;base64,${png}" alt="">` : esc(sessionName(s).charAt(0))}</span>`;
}

export function apoChips(d) {
  if (!d.apos.length) return '<span class="muted-text">No extra effects</span>';
  return apoChainOf(d)
    .map((a) => `<span class="chip ${a.cls} ${a.ignored ? 'strike' : ''}" title="${esc(a.name || '')}\n${esc(a.dll || '')}${a.ignored ? '\nNot applied' : ''}">${esc(a.vendor)} · ${a.slot}${a.composite ? '+' : ''}</span>`)
    .join('');
}

export function enhancementsLabel(d) {
  if (d.sysFxDisabled === 1) return '<span style="color:var(--warn)">Off</span>';
  if (d.sysFxDisabled === 0) return 'On';
  return d.apos.length ? 'On' : '-';
}
