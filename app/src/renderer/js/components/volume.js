// Volume slider with mute button, for devices ("dev") and sessions ("sess"), and its live updates.
import { $, $$, icon } from '../core/dom.js';
import { lookupByKey } from '../state/selectors.js';

export function muteIcon(kind, o) {
  if (kind === 'dev' && o.flow === 'capture') return o.mute ? 'MicOff' : 'Mic';
  return o.mute ? 'VolumeX' : 'Volume2';
}

export function volumeRow(kind, o) {
  const k = (kind === 'dev' ? 'd' : 's') + o.key;
  const v = Math.round((o.volume == null ? 0 : o.volume) * 100);
  return `<div class="vol-row">
    <button class="btn icon-only ${o.mute ? 'danger-on' : ''}" data-action="mute" data-kind="${kind}" data-key="${o.key}" data-mute="${k}" title="Mute / unmute">${icon(muteIcon(kind, o), 16)}</button>
    <input type="range" min="0" max="100" step="1" value="${v}" data-range="${k}" data-kind="${kind}" data-key="${o.key}" style="--val:${v}%" class="${o.mute ? 'is-muted' : ''}">
    <span class="pct" data-pct="${k}">${v}%</span>
  </div>`;
}

// While the user drags a slider, state updates must not move it back.
export const isBeingDragged = (el) => +el.dataset.drag > Date.now();
export const anySliderDragged = () => $$('[data-range]').some(isBeingDragged);

const percentOf = (o) => Math.round((o.volume || 0) * 100);

// Refreshes values that change often (volume, mute) without rebuilding the DOM.
export function patchVolumes() {
  for (const el of $$('[data-range]')) {
    const o = lookupByKey(el.dataset.range);
    if (!o) continue;
    const v = percentOf(o);
    if (!isBeingDragged(el) && +el.value !== v) {
      el.value = v;
      el.style.setProperty('--val', v + '%');
    }
    el.classList.toggle('is-muted', !!o.mute);
  }
  for (const el of $$('[data-pct]')) {
    const o = lookupByKey(el.dataset.pct);
    const r = $(`[data-range="${el.dataset.pct}"]`);
    if (o) el.textContent = (r && isBeingDragged(r) ? r.value : percentOf(o)) + '%';
  }
  for (const el of $$('[data-bigpct]')) {
    const o = lookupByKey(el.dataset.bigpct);
    const r = $(`[data-range="${el.dataset.bigpct}"]`);
    if (o) el.textContent = r && isBeingDragged(r) ? r.value : percentOf(o);
  }
  for (const el of $$('[data-voldb]')) {
    const o = lookupByKey(el.dataset.voldb);
    if (o && o.volumeDb != null) el.textContent = o.volumeDb.toFixed(1) + ' dB';
  }
  for (const el of $$('[data-mutecard]')) {
    const o = lookupByKey(el.dataset.mutecard);
    if (o) el.classList.toggle('is-muted', !!o.mute);
  }
  for (const el of $$('[data-mute]')) {
    const o = lookupByKey(el.dataset.mute);
    if (!o) continue;
    const muted = !!o.mute;
    if (el.classList.contains('danger-on') !== muted || !el.dataset.iconSet) {
      el.classList.toggle('danger-on', muted);
      el.innerHTML = icon(muteIcon(el.dataset.kind, o), 16);
      el.dataset.iconSet = '1';
    }
  }
}
