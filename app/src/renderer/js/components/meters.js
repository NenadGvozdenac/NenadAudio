// Level meters: markup, plus an animation loop fed by the helper's peak values (~30/s).
// Elements opt in with data attributes:
//   data-meter="d12" data-ch="0|max"  bar meter for device 12 (or "s40" for session 40)
//   data-db="d12"                     live dB readout
//   data-glow="d12"                   sets --lv / --lvl CSS variables for illustrations
import { $$ } from '../core/dom.js';

const CHANNEL_LABELS = ['L', 'R', 'C', 'LFE', 'BL', 'BR', 'SL', 'SR'];
const SCALE_TICKS = [-60, -40, -30, -20, -12, -6, -3, 0];
const PEAK_HOLD_MS = 1200;
const TEXT_INTERVAL_MS = 120;

export function meterEl(key, ch, size = '') {
  return `<div class="meter ${size}" data-meter="${key}" data-ch="${ch}"><div class="cover"></div><div class="peak"></div></div>`;
}

export function meterRows(device, size = '') {
  const n = Math.max(1, Math.min(device.channels || 2, 8));
  const rows = [];
  for (let i = 0; i < n; i++) {
    rows.push(`<div class="meter-row"><span class="ch">${n === 1 ? 'M' : CHANNEL_LABELS[i]}</span>${meterEl('d' + device.key, i, size)}</div>`);
  }
  return `<div class="meters">${rows.join('')}</div>`;
}

export function scaleRow() {
  return `<div class="scale"><span></span><div class="ticks">${SCALE_TICKS
    .map((db) => `<span style="left:${((db + 60) / 60) * 100}%">${db}</span>`)
    .join('')}</div></div>`;
}

// ---------------------------------------------------------------------- animation

const levels = new Map(); // key -> { target: [], value: [] }
let meterEls = [];
let dbEls = [];
let glowEls = [];
let lastText = 0;

const toPos = (v) => (v <= 0.001 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(v) + 60) / 60)));
const maxOf = (arr) => arr.reduce((a, b) => (b > a ? b : a), 0);

function setTarget(key, arr) {
  let e = levels.get(key);
  if (!e) {
    e = { target: [], value: [] };
    levels.set(key, e);
  }
  e.target = arr;
}

// Helper message: { d: { deviceKey: [peaks] }, s: { sessionKey: peak } }
export function onMeters(m) {
  for (const k in m.d) setTarget('d' + k, m.d[k]);
  for (const k in m.s) setTarget('s' + k, [m.s[k]]);
}

// Call after the DOM was rebuilt.
export function collectMeters() {
  meterEls = $$('[data-meter]').map((el) => ({
    key: el.dataset.meter, ch: el.dataset.ch, cover: el.querySelector('.cover'), peak: el.querySelector('.peak'), pk: 0, pkT: 0,
  }));
  dbEls = $$('[data-db]').map((el) => ({ el, key: el.dataset.db }));
  glowEls = $$('[data-glow]').map((el) => ({ el, key: el.dataset.glow }));
}

function frame(now) {
  // fast attack, smooth release
  for (const e of levels.values()) {
    for (let i = 0; i < e.target.length; i++) {
      const t = e.target[i] || 0;
      const c = e.value[i] || 0;
      e.value[i] = t > c ? t : c * 0.85 + t * 0.15;
    }
  }
  for (const m of meterEls) {
    const e = levels.get(m.key);
    const v = e ? (m.ch === 'max' ? maxOf(e.value) : e.value[+m.ch] || 0) : 0;
    const p = toPos(v);
    m.cover.style.transform = `scaleX(${(1 - p).toFixed(4)})`;
    if (p >= m.pk) {
      m.pk = p;
      m.pkT = now;
    } else if (now - m.pkT > PEAK_HOLD_MS) {
      m.pk = Math.max(p, m.pk - 0.006);
    }
    m.peak.style.left = `calc(${(m.pk * 100).toFixed(2)}% - 2px)`;
    m.peak.style.opacity = m.pk > 0.02 ? '0.9' : '0';
  }
  if (now - lastText > TEXT_INTERVAL_MS) {
    lastText = now;
    for (const d of dbEls) {
      const e = levels.get(d.key);
      const v = e ? maxOf(e.value) : 0;
      d.el.textContent = v > 0.00001 ? `${(20 * Math.log10(v)).toFixed(1)} dB` : '-∞ dB';
    }
  }
  for (const g of glowEls) {
    const e = levels.get(g.key);
    const p = toPos(e ? maxOf(e.value) : 0);
    g.el.style.setProperty('--lvl', (p * p).toFixed(3));
    g.el.style.setProperty('--lv', p.toFixed(3));
  }
  requestAnimationFrame(frame);
}

export function startMeterLoop() {
  requestAnimationFrame(frame);
}
