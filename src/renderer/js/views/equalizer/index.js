// Equalizer page: a curve editor for Equalizer APO. Points on the curve are dragged with the mouse,
// values can be typed in the table, and every change is written to config.txt right away, which
// Equalizer APO applies to the sound by itself.
//
// The page keeps its own state (below) and repaints parts of itself; the router rebuilds it only
// when what equalizerSignature() covers changes.
import { $, $$, esc, icon } from '../../core/dom.js';
import { api } from '../../core/api.js';
import { store } from '../../core/store.js';
import { devTitle, deviceIcon } from '../../domain/audio.js';
import { fmtHz } from '../../domain/format.js';
import * as model from '../../domain/eq-edit.js';
import { defaultDevice, eqStatus } from '../../state/selectors.js';
import { DB_PER_UNIT, DECADES_PER_UNIT, H, W, chartContents, dbOfY, fOfX, insidePlot } from './chart.js';

const WRITE_MS = 120; // at most one write of config.txt per this interval while dragging
const UNDO_LIMIT = 100;
const COALESCE_MS = 700; // wheel and arrow-key steps within this time are one undo step

const ed = {
  eq: null, // the parsed config the editor last took in
  draft: null, // { preamp, filters } being edited: the part written in config.txt itself
  original: null, // the draft when the page was first opened, for "Revert"
  base: null, // what included files add, drawn but not edited
  selected: null, // filter id
  undo: [],
  redo: [],
  lastSnapshot: { kind: null, at: 0 },
  bypass: false,
  status: 'idle', // idle | saving | saved | reloaded | error
  error: null,
  known: [], // config.txt texts already reflected in the draft (loaded or written here)
  drag: null,
  pending: false,
  writing: false,
  timer: null,
};

const selectedFilter = () => (ed.draft ? ed.draft.filters.find((f) => f.id === ed.selected) : null);

// ---------------------------------------------------------------------- loading

function remember(text) {
  ed.known.push(text);
  if (ed.known.length > 20) ed.known.shift();
}

// Returns true when the draft was replaced, false when only included files may have changed.
function takeConfig(eq) {
  ed.eq = eq;
  ed.base = model.baseFromConfig(eq);
  const text = eq.files[0] ? eq.files[0].text : '';
  if (!ed.draft) {
    ed.draft = model.draftFromConfig(eq);
    ed.original = model.cloneDraft(ed.draft);
    remember(text);
    return true;
  }
  // written by this editor, or a change it is about to overwrite anyway
  if (ed.known.includes(text) || ed.drag || ed.pending || ed.writing) return false;
  // changed outside the app (Equalizer APO Editor, a text editor...): take it in, undoably
  const index = ed.draft.filters.findIndex((f) => f.id === ed.selected);
  snapshot('reload');
  ed.draft = model.draftFromConfig(eq);
  ed.selected = index >= 0 && ed.draft.filters[index] ? ed.draft.filters[index].id : null;
  remember(text);
  setStatus('reloaded');
  return true;
}

// 'draft' when the curve being edited was replaced, 'base' when only included files may differ.
function syncFromStore() {
  if (!store.eq || store.eq === ed.eq || store.eq.readOnly) return null;
  return takeConfig(store.eq) ? 'draft' : 'base';
}

// ---------------------------------------------------------------------- changes, undo, saving

function snapshot(kind = null) {
  const now = Date.now();
  if (kind && kind === ed.lastSnapshot.kind && now - ed.lastSnapshot.at < COALESCE_MS) {
    ed.lastSnapshot.at = now;
    return;
  }
  ed.lastSnapshot = { kind, at: now };
  ed.undo.push(model.cloneDraft(ed.draft));
  if (ed.undo.length > UNDO_LIMIT) ed.undo.shift();
  ed.redo = [];
}

// Runs a change to the draft, saves it and repaints. rows: 'full' rebuilds the table.
function change(mutate, { kind = null, snap = true, rows = 'patch' } = {}) {
  if (snap) snapshot(kind);
  mutate();
  ed.bypass = false;
  save();
  paint(rows);
}

function step(from, to) {
  while (from.length) {
    const prev = from.pop();
    if (model.sameDraft(prev, ed.draft)) continue;
    to.push(model.cloneDraft(ed.draft));
    ed.draft = prev;
    if (!selectedFilter()) ed.selected = null;
    ed.lastSnapshot = { kind: null, at: 0 };
    ed.bypass = false;
    save();
    paint('full');
    return;
  }
}

const undo = () => step(ed.undo, ed.redo);
const redo = () => step(ed.redo, ed.undo);

function save() {
  ed.pending = true;
  if (!ed.timer && !ed.writing) ed.timer = setTimeout(flush, WRITE_MS);
}

async function flush() {
  ed.timer = null;
  if (!ed.pending) return;
  ed.pending = false;
  ed.writing = true;
  setStatus('saving');
  let result;
  try {
    result = await api.eq.write(model.toEdit(ed.draft, ed.bypass));
  } catch (err) {
    result = { ok: false, error: err.message };
  }
  ed.writing = false;
  if (result.ok) {
    remember(result.text);
    setStatus('saved');
  } else {
    setStatus('error', result.error);
  }
  if (ed.pending) ed.timer = setTimeout(flush, WRITE_MS);
}

function setStatus(status, error = null) {
  ed.status = status;
  ed.error = error;
  paintStatus();
}

// ---------------------------------------------------------------------- page

const TYPE_OPTIONS = (current) => model.TYPES
  .map((t) => `<option value="${t.id}" ${t.id === model.editableType(current) ? 'selected' : ''}>${t.name}</option>`)
  .join('');

const num = (v, digits) => (v == null || !Number.isFinite(v) ? '' : String(+v.toFixed(digits)));
const shownQ = (f) => (f.q != null ? f.q : f.bw != null ? +(Math.sqrt(Math.pow(2, f.bw)) / (Math.pow(2, f.bw) - 1)).toFixed(2) : null);

function rowHtml(f, i) {
  const gain = model.hasGain(f);
  return `<tr data-id="${f.id}" class="${f.id === ed.selected ? 'selected' : ''} ${f.on ? '' : 'off'}">
    <td class="idx">${i + 1}</td>
    <td><label class="switch" title="On / off"><input type="checkbox" data-eq="on" ${f.on ? 'checked' : ''}><span class="track"></span></label></td>
    <td><select data-eq="type">${TYPE_OPTIONS(f.type)}</select></td>
    <td><div class="unit-field"><input type="number" step="any" data-eq="fc" value="${num(f.fc, 1)}"><span>Hz</span></div></td>
    <td><div class="unit-field"><input type="number" step="any" data-eq="gain" value="${gain ? num(f.gain, 1) : ''}" ${gain ? '' : 'disabled placeholder="-"'}><span>dB</span></div></td>
    <td><div class="unit-field"><input type="number" step="any" data-eq="q" value="${num(shownQ(f), 2)}"><span>Q</span></div></td>
    <td><button class="btn icon-only sm" data-eq-action="delete" title="Remove this filter">${icon('Trash2', 14)}</button></td>
  </tr>`;
}

const rowsHtml = () => (ed.draft.filters.length
  ? ed.draft.filters.map(rowHtml).join('')
  : `<tr class="empty-row"><td colspan="7">No filters yet. Double-click the chart or use "Add filter".</td></tr>`);

function devicesLine() {
  const st = eqStatus();
  const output = defaultDevice('render');
  const chips = st.perDevice.map((p) => `<span class="chip ${p.ignored ? 'warn' : 'eq'}">${icon(deviceIcon(p.d), 12)} ${esc(devTitle(p.d))}${p.d.state !== 1 ? ' (inactive)' : ''}</span>`);
  const onOutput = output && st.perDevice.some((p) => p.d.key === output.key);
  const warn = onOutput ? '' : `<div class="notice" style="margin-top:12px">${icon('Info', 16)}<div>Equalizer APO is not installed on the current default output${output ? ` (<b>${esc(devTitle(output))}</b>)` : ''}, so you will not hear these changes there. Use <b>Devices</b> to add it.</div></div>`;
  return `<div class="eq-applies"><span class="eyebrow">Applies to</span><div class="chips">${chips.join('') || '<span class="chip warn">No device</span>'}</div></div>${warn}`;
}

function toolbar() {
  return `<div class="eq-toolbar">
    <div class="group">
      <button class="btn sm" data-eq-action="undo" title="Undo (Ctrl+Z)" ${ed.undo.length ? '' : 'disabled'}>${icon('Undo2', 14)}</button>
      <button class="btn sm" data-eq-action="redo" title="Redo (Ctrl+Y)" ${ed.redo.length ? '' : 'disabled'}>${icon('Redo2', 14)}</button>
      <button class="btn sm" data-eq-action="add" ${ed.draft.filters.length >= model.MAX_FILTERS ? 'disabled' : ''}>${icon('Plus', 14)} Add filter</button>
      <button class="btn sm" data-eq-action="revert" title="Go back to the curve you had when you opened this page" ${model.sameDraft(ed.draft, ed.original) ? 'disabled' : ''}>${icon('RotateCcw', 14)} Revert</button>
    </div>
    <div class="group">
      <label class="eq-preamp" title="Lowers the whole curve so boosts do not clip">Preamp
        <div class="unit-field"><input type="number" step="any" data-eq="preamp" value="${num(ed.draft.preamp, 1)}"><span>dB</span></div>
      </label>
      <span id="eq-headroom">${headroomHtml()}</span>
      <label class="switch" title="Listen without the curve to compare. Turns off when you edit."><input type="checkbox" data-eq="bypass" ${ed.bypass ? 'checked' : ''}><span class="track"></span>Bypass</label>
    </div>
  </div>`;
}

export function equalizerView() {
  const head = `<div class="page-head">
      <div><h1>Equalizer</h1><p>Shape the Equalizer APO curve. Every change is applied to the sound right away.</p></div>
      <div class="actions">
        <button class="btn" data-action="open" data-target="eq-configurator" title="Choose the devices Equalizer APO is installed on">${icon('Settings2', 15)} Devices</button>
        <button class="btn" data-action="open" data-target="eq-backups" title="Copies of config.txt saved before this editor changed it">${icon('History', 15)} Backups</button>
        <button class="btn icon-only" data-action="open" data-target="eq-folder" title="Open the configuration folder">${icon('FolderOpen', 15)}</button>
      </div>
    </div>`;
  if (!eqStatus()) {
    return `${head}<div class="empty" style="margin-top:60px">${icon('AudioWaveform', 26)}<p>Equalizer APO is not installed. Install it from equalizerapo.com to shape the sound of your outputs.</p></div>`;
  }
  if (!store.eq) return `${head}<div class="empty" style="margin-top:60px">Loading configuration...</div>`;
  if (store.eq.readOnly) {
    return `${head}<div class="notice bad">${icon('TriangleAlert', 16)}<div><b>This curve cannot be edited here.</b> ${esc(store.eq.readOnly)}
      <div><button class="btn sm" data-action="open" data-target="eq-editor">${icon('ExternalLink', 13)} Open Equalizer APO Editor</button></div></div></div>`;
  }
  syncFromStore();
  return `${head}
    <div class="card eq-editor">
      ${devicesLine()}
      ${toolbar()}
      <div class="eq-canvas">
        <svg id="eq-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, sans-serif">${chartContents(ed)}</svg>
        <div class="eq-readout" id="eq-readout"></div>
      </div>
      <div class="eq-hint">
        <span>${icon('Move', 13)} Drag a point to change frequency and gain</span>
        <span>${icon('MousePointer2', 13)} Scroll over a point to make it wider or narrower (Q)</span>
        <span>${icon('Plus', 13)} Double-click to add a filter</span>
        <span>Shift for fine steps · Delete removes · arrows nudge</span>
      </div>
      <div class="eq-status" id="eq-status">${statusHtml()}</div>
      <table class="ftable eq-table">
        <thead><tr><th>#</th><th>On</th><th>Type</th><th>Frequency</th><th>Gain</th><th>Width</th><th></th></tr></thead>
        <tbody id="eq-rows">${rowsHtml()}</tbody>
      </table>
    </div>`;
}

// Everything that rebuilds this page; the curve itself is repainted by the page.
export function equalizerSignature() {
  const st = eqStatus();
  const out = defaultDevice('render');
  return [
    st ? st.perDevice.map((p) => `${p.d.key}:${p.d.state}:${p.ignored}`).join() : 'none',
    out ? out.key : '',
    store.eq ? `loaded:${store.eq.readOnly || ''}` : '',
  ].join('#');
}

// Called after every render while the page is shown: takes in config changes made elsewhere.
export function patchEqualizer() {
  const changed = syncFromStore();
  if (changed === 'draft') paint('full');
  else if (changed === 'base') paint(); // keeps the focus in a field being typed in
}

// ---------------------------------------------------------------------- repainting

function paint(rows = 'patch') {
  const svg = $('#eq-svg');
  if (!svg || !ed.draft) return;
  svg.innerHTML = chartContents(ed);
  const body = $('#eq-rows');
  if (rows === 'full' || body.querySelectorAll('tr[data-id]').length !== ed.draft.filters.length) body.innerHTML = rowsHtml();
  else patchRows(body);
  const preamp = $('[data-eq="preamp"]');
  if (preamp && document.activeElement !== preamp) preamp.value = num(ed.draft.preamp, 1);
  const bypass = $('[data-eq="bypass"]');
  if (bypass) bypass.checked = ed.bypass;
  paintStatus();
}

function patchRows(body) {
  ed.draft.filters.forEach((f, i) => {
    const tr = body.children[i];
    if (!tr) return;
    if (+tr.dataset.id !== f.id) {
      tr.outerHTML = rowHtml(f, i);
      return;
    }
    tr.classList.toggle('selected', f.id === ed.selected);
    tr.classList.toggle('off', !f.on);
    const set = (field, value) => {
      const input = $(`[data-eq="${field}"]`, tr);
      if (input && document.activeElement !== input) input.value = value;
    };
    set('fc', num(f.fc, 1));
    if (model.hasGain(f)) set('gain', num(f.gain, 1));
    set('q', num(shownQ(f), 2));
    const on = $('[data-eq="on"]', tr);
    if (on) on.checked = f.on;
  });
}

function paintStatus() {
  const el = $('#eq-status');
  if (!el || !ed.draft) return;
  $$('[data-eq-action="undo"]').forEach((b) => (b.disabled = !ed.undo.length));
  $$('[data-eq-action="redo"]').forEach((b) => (b.disabled = !ed.redo.length));
  $$('[data-eq-action="revert"]').forEach((b) => (b.disabled = model.sameDraft(ed.draft, ed.original)));
  $$('[data-eq-action="add"]').forEach((b) => (b.disabled = ed.draft.filters.length >= model.MAX_FILTERS));

  const headroom = $('#eq-headroom');
  if (headroom) headroom.innerHTML = headroomHtml();
  el.innerHTML = statusHtml();
}

function headroomHtml() {
  const peak = model.peakLevel(ed.draft, ed.base);
  return peak > 0.05
    ? `<span class="chip warn" title="Boosts above 0 dB can distort loud sounds">${icon('TriangleAlert', 12)} Peaks at +${peak.toFixed(1)} dB</span> <button class="btn sm" data-eq-action="auto-preamp" title="Set the preamp so the curve peaks at 0 dB">Auto preamp</button>`
    : `<span class="chip ok" title="The curve stays at or below 0 dB, so it cannot clip">${icon('ShieldCheck', 12)} No clipping</span>`;
}

function statusHtml() {
  let html;
  switch (ed.status) {
    case 'error':
      html = `<span class="bad">${icon('TriangleAlert', 14)} ${esc(ed.error)}</span>`;
      break;
    case 'reloaded':
      html = `<span>${icon('RefreshCw', 14)} config.txt was changed outside this app; the editor now shows the new curve.</span>`;
      break;
    case 'saving':
    case 'saved':
      html = ed.bypass
        ? `<span class="warn">${icon('PowerOff', 14)} Bypassed: you hear the sound without the curve.</span>`
        : `<span class="ok">${icon('Check', 14)} Applied to Equalizer APO</span>`;
      break;
    default:
      html = `<span>${icon('Info', 14)} Changes are saved to config.txt as you edit. A backup is kept under Backups.</span>`;
  }
  return html;
}

// ---------------------------------------------------------------------- actions

function select(id) {
  if (ed.selected === id) return;
  ed.selected = id;
  paint();
}

function addFilter(fc, gain = 0) {
  if (ed.draft.filters.length >= model.MAX_FILTERS) return;
  const f = model.newFilter(fc, gain);
  change(() => {
    ed.draft.filters.push(f);
    ed.selected = f.id;
  }, { rows: 'full' });
}

function removeFilter(id) {
  const index = ed.draft.filters.findIndex((f) => f.id === id);
  if (index < 0) return;
  change(() => {
    ed.draft.filters.splice(index, 1);
    const next = ed.draft.filters[Math.min(index, ed.draft.filters.length - 1)];
    ed.selected = next ? next.id : null;
  }, { rows: 'full' });
}

const ACTIONS = {
  undo,
  redo,
  add: () => addFilter(model.freeFrequency(ed.draft.filters)),
  revert: () => change(() => {
    ed.draft = model.cloneDraft(ed.original);
    if (!selectedFilter()) ed.selected = null;
  }, { rows: 'full' }),
  'auto-preamp': () => change(() => {
    ed.draft.preamp = model.autoPreamp(ed.draft, ed.base);
  }),
  delete: (b) => removeFilter(+b.closest('tr').dataset.id),
};

const filterOf = (el) => {
  const tr = el.closest('tr[data-id]');
  return tr ? ed.draft.filters.find((f) => f.id === +tr.dataset.id) : null;
};

function onFieldInput(el, committed) {
  const field = el.dataset.eq;
  if (field === 'bypass') {
    ed.bypass = el.checked;
    save();
    paint();
    return;
  }
  if (field === 'preamp') {
    const v = parseFloat(el.value);
    if (!Number.isFinite(v)) return;
    change(() => {
      ed.draft.preamp = +Math.min(model.LIMITS.preampMax, Math.max(model.LIMITS.preampMin, v)).toFixed(1);
    }, { kind: 'field:preamp' });
    if (committed) el.value = num(ed.draft.preamp, 1);
    return;
  }
  const f = filterOf(el);
  if (!f) return;
  ed.selected = f.id;
  if (field === 'on') {
    change(() => {
      f.on = el.checked;
    });
    return;
  }
  if (field === 'type') {
    change(() => model.setValues(f, { type: el.value }), { rows: 'full' });
    return;
  }
  const v = parseFloat(el.value);
  if (!Number.isFinite(v) || (field === 'q' && v <= 0) || (field === 'fc' && v <= 0)) return;
  change(() => model.setValues(f, { [field]: v }), { kind: `field:${f.id}:${field}` });
  if (committed) el.value = num(field === 'q' ? f.q : f[field], field === 'q' ? 2 : 1);
}

// Arrow keys in a number field: frequency and Q move in musical steps, gain and preamp in dB.
function stepField(el, up, fine) {
  const field = el.dataset.eq;
  const v = parseFloat(el.value);
  if (!Number.isFinite(v)) return;
  const dir = up ? 1 : -1;
  if (field === 'fc') el.value = +(v * Math.pow(fine ? 1.005 : 1.03, dir)).toFixed(v < 100 ? 1 : 0);
  else if (field === 'q') el.value = +(v * Math.pow(fine ? 1.02 : 1.1, dir)).toFixed(2);
  else el.value = +(v + dir * (fine ? 0.1 : 0.5)).toFixed(1);
  onFieldInput(el, true);
}

// Keys while the page is shown and no field has focus.
function nudge(e) {
  const f = selectedFilter();
  const fine = e.shiftKey;
  switch (e.key) {
    case 'Delete':
    case 'Backspace':
      if (f) removeFilter(f.id);
      return true;
    case 'ArrowLeft':
    case 'ArrowRight':
      if (!f) return false;
      change(() => model.setValues(f, { fc: f.fc * Math.pow(fine ? 1.005 : 1.03, e.key === 'ArrowRight' ? 1 : -1) }), { kind: `key:${f.id}` });
      return true;
    case 'ArrowUp':
    case 'ArrowDown':
      if (!f || !model.hasGain(f)) return false;
      change(() => model.setValues(f, { gain: (f.gain || 0) + (e.key === 'ArrowUp' ? 1 : -1) * (fine ? 0.1 : 0.5) }), { kind: `key:${f.id}` });
      return true;
    default:
      return false;
  }
}

// ---------------------------------------------------------------------- mouse on the chart

function chartPoint(svg, e) {
  const r = svg.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * W) / r.width, y: ((e.clientY - r.top) * H) / r.height };
}

function onPointerDown(e) {
  const svg = e.target.closest('#eq-svg');
  if (!svg || e.button !== 0) return;
  const p = chartPoint(svg, e);
  const pointEl = e.target.closest('.eq-point');
  if (!pointEl) {
    if (insidePlot(p.x, p.y)) select(null);
    return;
  }
  const f = ed.draft.filters.find((x) => x.id === +pointEl.dataset.id);
  if (!f) return;
  e.preventDefault();
  ed.selected = f.id;
  snapshot();
  ed.drag = { id: f.id, x0: p.x, y0: p.y, fc0: f.fc, gain0: f.gain || 0, pointerId: e.pointerId };
  svg.setPointerCapture(e.pointerId);
  svg.classList.add('dragging');
  paint();
}

function onPointerMove(e) {
  const svg = $('#eq-svg');
  if (!svg || (!ed.drag && !e.target.closest('#eq-svg'))) return;
  const p = chartPoint(svg, e);
  const readout = $('#eq-readout');
  if (readout) {
    readout.textContent = insidePlot(p.x, p.y) ? `${fmtHz(+fOfX(p.x).toPrecision(3))}  ·  ${dbOfY(p.y) >= 0 ? '+' : ''}${dbOfY(p.y).toFixed(1)} dB` : '';
  }
  if (!ed.drag || e.pointerId !== ed.drag.pointerId) return;
  const f = ed.draft.filters.find((x) => x.id === ed.drag.id);
  if (!f) return;
  const k = e.shiftKey ? 0.15 : 1;
  const values = { fc: ed.drag.fc0 * Math.pow(10, (p.x - ed.drag.x0) * DECADES_PER_UNIT * k) };
  if (model.hasGain(f)) values.gain = ed.drag.gain0 - ((p.y - ed.drag.y0) * DB_PER_UNIT * k) / model.pointScale(f);
  change(() => model.setValues(f, values), { snap: false });
}

function endDrag() {
  if (!ed.drag) return;
  ed.drag = null;
  const svg = $('#eq-svg');
  if (svg) svg.classList.remove('dragging');
}

function onWheel(e) {
  const pointEl = e.target.closest('#eq-svg .eq-point');
  const id = ed.drag ? ed.drag.id : pointEl ? +pointEl.dataset.id : null;
  const f = id != null && ed.draft.filters.find((x) => x.id === id);
  if (!f) return;
  e.preventDefault();
  ed.selected = f.id;
  const q = f.q != null ? f.q : 0.71;
  const factor = Math.pow(e.shiftKey ? 1.02 : 1.12, e.deltaY < 0 ? 1 : -1);
  change(() => model.setValues(f, { q: q * factor }), { kind: `wheel:${f.id}` });
}

function onDoubleClick(e) {
  const svg = e.target.closest('#eq-svg');
  if (!svg || e.target.closest('.eq-point')) return;
  const p = chartPoint(svg, e);
  if (insidePlot(p.x, p.y)) addFilter(fOfX(p.x), dbOfY(p.y));
}

// ---------------------------------------------------------------------- binding

export function bindEqualizer() {
  const main = $('#view');
  main.addEventListener('pointerdown', (e) => {
    if (!ed.draft) return;
    onPointerDown(e);
    const tr = e.target.closest('#eq-rows tr[data-id]');
    if (tr) select(+tr.dataset.id);
  });
  main.addEventListener('pointermove', (e) => ed.draft && onPointerMove(e));
  main.addEventListener('pointerup', endDrag);
  main.addEventListener('pointercancel', endDrag);
  main.addEventListener('lostpointercapture', endDrag);
  main.addEventListener('pointerleave', (e) => {
    const readout = e.target.id === 'eq-svg' && $('#eq-readout');
    if (readout) readout.textContent = '';
  }, true);
  main.addEventListener('wheel', (e) => ed.draft && onWheel(e), { passive: false });
  main.addEventListener('dblclick', (e) => ed.draft && onDoubleClick(e));
  main.addEventListener('click', (e) => {
    const b = e.target.closest('[data-eq-action]');
    if (b && !b.disabled && ACTIONS[b.dataset.eqAction]) ACTIONS[b.dataset.eqAction](b);
  });
  main.addEventListener('input', (e) => {
    if (e.target.matches('input[data-eq]:not([type="checkbox"])')) onFieldInput(e.target, false);
  });
  main.addEventListener('change', (e) => {
    if (e.target.matches('[data-eq]')) onFieldInput(e.target, true);
  });
  main.addEventListener('keydown', (e) => {
    if (e.target.matches('input[type="number"][data-eq]') && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      stepField(e.target, e.key === 'ArrowUp', e.shiftKey);
    }
  });
  window.addEventListener('keydown', (e) => {
    if (store.view !== 'equalizer' || !ed.draft) return;
    if (e.target.closest && e.target.closest('input, select, textarea')) return;
    const key = e.key.toLowerCase();
    if (e.ctrlKey && key === 'z' && !e.shiftKey) undo();
    else if (e.ctrlKey && (key === 'y' || (key === 'z' && e.shiftKey))) redo();
    else if (!e.ctrlKey && !e.altKey && nudge(e)) e.preventDefault();
    else return;
    e.preventDefault();
  });
}
