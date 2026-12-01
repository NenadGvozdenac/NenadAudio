// SVG drawing of the curve editor: grid, curves and one draggable point per filter.
import { esc } from '../../core/dom.js';
import { eqResponse, eqValueAt } from '../../domain/eq-math.js';
import { fmtHz } from '../../domain/format.js';
import { LIMITS, hasGain, pointScale, totalCurve, typeInfo } from '../../domain/eq-edit.js';

export const W = 1000, H = 380;
const L = 46, R = 16, T = 16, B = 30;
const PW = W - L - R, PH = H - T - B;
const RANGE = LIMITS.gain;
const DECADES = Math.log10(LIMITS.fMax / LIMITS.fMin);

export const xOf = (f) => L + (Math.log10(f / LIMITS.fMin) / DECADES) * PW;
export const fOfX = (x) => LIMITS.fMin * Math.pow(10, ((x - L) / PW) * DECADES);
export const yOf = (db) => T + ((RANGE - Math.max(-RANGE, Math.min(RANGE, db))) / (2 * RANGE)) * PH;
export const dbOfY = (y) => RANGE - ((y - T) / PH) * 2 * RANGE;
// dB per chart unit, for relative dragging
export const DB_PER_UNIT = (2 * RANGE) / PH;
export const DECADES_PER_UNIT = DECADES / PW;
export const insidePlot = (x, y) => x >= L && x <= L + PW && y >= T && y <= T + PH;

const path = (pts, dy = 0) => pts.map((p, i) => `${i ? 'L' : 'M'}${xOf(p.f).toFixed(1)},${yOf(p.db + dy).toFixed(1)}`).join(' ');

function grid() {
  const parts = [];
  const majors = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  for (let dec = 10; dec <= 10000; dec *= 10) {
    for (let m = 1; m <= 9; m++) {
      const f = dec * m;
      if (f < LIMITS.fMin || f > LIMITS.fMax) continue;
      const major = majors.includes(f);
      parts.push(`<line x1="${xOf(f)}" x2="${xOf(f)}" y1="${T}" y2="${T + PH}" stroke="rgba(255,255,255,${major ? 0.07 : 0.03})"/>`);
      if (major) parts.push(`<text x="${xOf(f)}" y="${H - 8}" fill="#5f6779" font-size="12" text-anchor="middle">${f >= 1000 ? f / 1000 + 'k' : f}</text>`);
    }
  }
  for (let db = -RANGE; db <= RANGE; db += 3) {
    const major = db % 6 === 0;
    parts.push(`<line x1="${L}" x2="${L + PW}" y1="${yOf(db)}" y2="${yOf(db)}" stroke="rgba(255,255,255,${db === 0 ? 0.2 : major ? 0.06 : 0.025})"/>`);
    if (major) parts.push(`<text x="${L - 8}" y="${yOf(db) + 4}" fill="#5f6779" font-size="12" text-anchor="end">${db > 0 ? '+' + db : db}</text>`);
  }
  return parts.join('');
}

// Where a filter's point sits: on its own curve at its frequency.
function pointLevel(f) {
  if (hasGain(f)) return (f.gain || 0) * pointScale(f);
  if (typeInfo(f.type).id === 'NO') return 0;
  return eqValueAt({ filters: [{ ...f, on: true }], graphic: [] }, f.fc);
}

function point(f, index, selected) {
  const cx = xOf(Math.min(LIMITS.fMax, Math.max(LIMITS.fMin, f.fc)));
  const cy = yOf(pointLevel(f));
  const color = !hasGain(f) ? '#38bdf8' : (f.gain || 0) >= 0 ? '#34d399' : '#fb7185';
  const tip = `${index + 1}. ${typeInfo(f.type).name} ${fmtHz(f.fc)}${hasGain(f) ? `, ${f.gain} dB` : ''}${f.q != null ? `, Q ${f.q}` : ''}${f.on ? '' : ' (off)'}`;
  return `<g class="eq-point${selected ? ' selected' : ''}${f.on ? '' : ' off'}" data-id="${f.id}">
    <title>${esc(tip)}</title>
    ${selected ? `<circle cx="${cx}" cy="${cy}" r="19" fill="${color}" opacity="0.16"/>` : ''}
    <circle cx="${cx}" cy="${cy}" r="${selected ? 13 : 11}" fill="#0d1016" stroke="${color}" stroke-width="${selected ? 3 : 2}"${f.on ? '' : ' stroke-dasharray="3 3"'}/>
    <text x="${cx}" y="${cy + 4}" fill="#e7eaf0" font-size="11" font-weight="700" text-anchor="middle">${index + 1}</text>
  </g>`;
}

/**
 * @param {object} ed  editor state: draft, base, selected
 * @returns {string}   the contents of the chart's <svg>
 */
export function chartContents(ed) {
  const { draft, base } = ed;
  const total = totalCurve(draft, base, 320);
  const parts = [`<defs>
    <linearGradient id="eqeStroke" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#a78bfa"/></linearGradient>
    <linearGradient id="eqeFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.24"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0.02"/></linearGradient>
    <clipPath id="eqePlot"><rect x="${L}" y="${T}" width="${PW}" height="${PH}"/></clipPath>
  </defs>`, `<rect class="eq-plot" x="${L}" y="${T}" width="${PW}" height="${PH}" fill="transparent"/>`, grid()];

  const curves = [];
  if (base.filters.length || base.graphic.length) {
    curves.push(`<path d="${path(eqResponse({ filters: base.filters, graphic: base.graphic }, 320))}" fill="none" stroke="#94a3b8" stroke-width="1.5" opacity="0.5"/>`);
  }
  const sel = draft.filters.find((f) => f.id === ed.selected);
  if (sel && sel.on) {
    const own = eqResponse({ filters: [sel], graphic: [] }, 320);
    curves.push(`<path d="${path(own)} L${xOf(LIMITS.fMax)},${yOf(0)} L${xOf(LIMITS.fMin)},${yOf(0)} Z" fill="rgba(251,191,36,0.10)" stroke="#fbbf24" stroke-width="1.5" stroke-opacity="0.7"/>`);
  }
  curves.push(`<path d="${path(total)} L${xOf(LIMITS.fMax)},${yOf(0)} L${xOf(LIMITS.fMin)},${yOf(0)} Z" fill="url(#eqeFill)"/>`);
  const pre = draft.preamp + base.preamp;
  if (pre) curves.push(`<path d="${path(total, pre)}" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="5 5" opacity="0.75"/>`);
  curves.push(`<path d="${path(total)}" fill="none" stroke="url(#eqeStroke)" stroke-width="3" stroke-linejoin="round"/>`);
  parts.push(`<g clip-path="url(#eqePlot)" pointer-events="none">${curves.join('')}</g>`);

  // the selected point last, so it is drawn on top
  const order = draft.filters.map((f, i) => [f, i]).sort((a, b) => (a[0].id === ed.selected) - (b[0].id === ed.selected));
  for (const [f, i] of order) {
    if (f.fc) parts.push(point(f, i, f.id === ed.selected));
  }
  return parts.join('');
}
