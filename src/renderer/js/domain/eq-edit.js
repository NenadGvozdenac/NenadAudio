// The curve editor's model: filter types, the editable part of config.txt and editing rules.
import { eqResponse } from './eq-math.js';

export const TYPES = [
  { id: 'PK', name: 'Peak', gain: true },
  { id: 'LSC', name: 'Low shelf', gain: true },
  { id: 'HSC', name: 'High shelf', gain: true },
  { id: 'LPQ', name: 'Low-pass', gain: false },
  { id: 'HPQ', name: 'High-pass', gain: false },
  { id: 'NO', name: 'Notch', gain: false },
  { id: 'BP', name: 'Band-pass', gain: false },
  { id: 'AP', name: 'All-pass', gain: false },
];
const BY_ID = Object.fromEntries(TYPES.map((t) => [t.id, t]));
// config.txt types the editor writes in their closest editable form once a value is changed
const ALIASES = { PEQ: 'PK', LP: 'LPQ', HP: 'HPQ', LS: 'LSC', LSQ: 'LSC', HS: 'HSC', HSQ: 'HSC' };

export const LIMITS = Object.freeze({ fMin: 20, fMax: 20000, gain: 18, qMin: 0.1, qMax: 30, preampMin: -30, preampMax: 12 });
export const MAX_FILTERS = 64;

export function editableType(type) {
  const head = String(type || '').toUpperCase().split(' ')[0];
  return BY_ID[head] ? head : ALIASES[head] || 'PK';
}

export const typeInfo = (type) => BY_ID[editableType(type)];
export const hasGain = (f) => typeInfo(f.type).gain;
// A shelf crosses its frequency at half its gain: its point is drawn there, on its own curve.
export const pointScale = (f) => (typeInfo(f.type).id === 'LSC' || typeInfo(f.type).id === 'HSC' ? 0.5 : 1);

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = (v, digits) => +v.toFixed(digits);
const bwToQ = (bw) => {
  const p = Math.pow(2, bw);
  return Math.sqrt(p) / (p - 1);
};

let nextId = 1;

// Filters and preamp written in config.txt itself: the part the editor changes.
const isTop = (x) => x.top && !x.device;

export function draftFromConfig(eq) {
  return {
    preamp: round(eq.preamps.filter(isTop).reduce((a, p) => a + p.gain, 0), 1),
    filters: eq.filters.filter(isTop).map((f) => ({
      id: nextId++, on: f.on, type: f.type, fc: f.fc, gain: f.gain, q: f.q, bw: f.bw, raw: f.raw,
    })),
  };
}

// What included files and graphic EQ lines add on top of the editable part.
export function baseFromConfig(eq) {
  return {
    filters: eq.filters.filter((f) => !isTop(f)),
    graphic: eq.graphic,
    preamp: eq.preamps.filter((p) => !isTop(p)).reduce((a, p) => a + p.gain, 0),
  };
}

export const cloneDraft = (d) => ({ preamp: d.preamp, filters: d.filters.map((f) => ({ ...f })) });
export const sameDraft = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Applies a change of frequency, gain, Q or type: the filter is then written from its values
// instead of its original config.txt text.
export function setValues(f, values) {
  if (f.raw !== undefined || f.type !== editableType(f.type)) {
    f.type = editableType(f.type);
    if (f.q == null) f.q = f.bw != null ? round(bwToQ(f.bw), 2) : 0.71;
    f.bw = null;
    f.raw = undefined;
  }
  if (values.type != null) f.type = editableType(values.type);
  if (values.fc != null) f.fc = round(clamp(values.fc, LIMITS.fMin, LIMITS.fMax), values.fc < 100 ? 1 : 0);
  if (values.gain != null) f.gain = round(clamp(values.gain, -LIMITS.gain, LIMITS.gain), 1);
  if (values.q != null) f.q = round(clamp(values.q, LIMITS.qMin, LIMITS.qMax), 2);
  if (hasGain(f) && f.gain == null) f.gain = 0;
}

export function newFilter(fc, gain = 0) {
  const f = { id: nextId++, on: true, type: 'PK', fc: 1000, gain: 0, q: 1 };
  setValues(f, { fc, gain });
  return f;
}

// A frequency for a new filter: the middle of the widest gap between the existing ones.
export function freeFrequency(filters) {
  const marks = [LIMITS.fMin, ...filters.map((f) => f.fc).filter((v) => v > LIMITS.fMin && v < LIMITS.fMax).sort((a, b) => a - b), LIMITS.fMax];
  let best = 1000, width = 0;
  for (let i = 1; i < marks.length; i++) {
    const w = Math.log(marks[i] / marks[i - 1]);
    if (w > width) {
      width = w;
      best = Math.sqrt(marks[i] * marks[i - 1]);
    }
  }
  return best;
}

// The curve of the editable filters plus everything included from other files.
export function totalCurve(draft, base, count = 300) {
  return eqResponse({ filters: [...base.filters, ...draft.filters], graphic: base.graphic }, count);
}

// Highest level of the curve after the preamp, in dB: above 0 the output can clip.
export function peakLevel(draft, base) {
  return Math.max(...totalCurve(draft, base, 400).map((p) => p.db)) + draft.preamp + base.preamp;
}

// The preamp that brings the loudest part of the curve down to 0 dB.
export function autoPreamp(draft, base) {
  const boost = Math.max(0, Math.max(...totalCurve(draft, base, 400).map((p) => p.db)) + base.preamp);
  return clamp(-Math.ceil(boost * 10) / 10, LIMITS.preampMin, 0);
}

// What is sent to the main process; bypass writes every filter off and no preamp, for comparing.
export function toEdit(draft, bypass) {
  return {
    preamp: bypass ? 0 : draft.preamp,
    filters: draft.filters.map((f) => ({ on: bypass ? false : f.on, type: f.type, fc: f.fc, gain: f.gain, q: f.q, raw: f.raw })),
  };
}
