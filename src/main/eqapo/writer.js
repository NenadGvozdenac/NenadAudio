// Writes the curve editor's preamp and filters into Equalizer APO's config.txt.
// Every other line (comments, includes, graphic EQ, other commands) is kept where it was; the
// Preamp and Filter lines are replaced by one block at the position of the first of them.

const PREAMP_LINE = /^\s*preamp\s*:/i;
const FILTER_LINE = /^\s*filter\s*\d*\s*:/i;
// commands that make later filters apply to only some devices, channels or stages: moving the
// filters into one block would change what they apply to
const SCOPE_LINE = /^\s*(device|channel|stage)\s*:/i;

// Filter types the editor can write, and which of them take a gain.
const TYPES = new Set(['PK', 'LSC', 'HSC', 'LPQ', 'HPQ', 'NO', 'BP', 'AP']);
const GAIN_TYPES = new Set(['PK', 'LSC', 'HSC']);
const MAX_FILTERS = 64;

class EqConfigError extends Error {}

const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const fmt = (v, digits) => String(+v.toFixed(digits));

function formatFilter(f) {
  const state = f.on ? 'ON' : 'OFF';
  // an untouched filter keeps its original text, only its ON / OFF state can change
  if (typeof f.raw === 'string' && /^(ON|OFF)\s+[A-Z]/i.test(f.raw) && f.raw.length < 200 && !/[\r\n]/.test(f.raw)) {
    return f.raw.replace(/^(ON|OFF)/i, state);
  }
  const type = String(f.type || '').toUpperCase();
  if (!TYPES.has(type)) throw new EqConfigError(`unsupported filter type ${f.type}`);
  if (!finite(f.fc) || !finite(f.q)) throw new EqConfigError('filter without frequency or Q');
  const fc = clamp(f.fc, 10, 24000);
  let text = `${state} ${type} Fc ${fmt(fc, fc < 100 ? 1 : 0)} Hz`;
  if (GAIN_TYPES.has(type)) text += ` Gain ${fmt(clamp(finite(f.gain) ? f.gain : 0, -30, 30), 1)} dB`;
  return `${text} Q ${fmt(clamp(f.q, 0.05, 50), 2)}`;
}

// Why the editor cannot change this config.txt, or null when it can.
function readOnlyReason(text) {
  const line = String(text || '').split(/\r?\n/).find((l) => SCOPE_LINE.test(l));
  if (!line) return null;
  const cmd = SCOPE_LINE.exec(line)[1];
  return `config.txt applies filters per ${cmd.toLowerCase()} ("${line.trim().slice(0, 60)}"), so edit it with the Equalizer APO Editor.`;
}

/**
 * @param {string} text current config.txt
 * @param {{ preamp: number, filters: object[] }} edit
 * @returns {string} the new config.txt
 */
function buildConfig(text, edit) {
  const bom = text.startsWith('﻿') ? '﻿' : '';
  const body = bom ? text.slice(1) : text;
  const eol = body.includes('\r\n') ? '\r\n' : '\n';
  const lines = body.split(/\r?\n/);
  const readOnly = readOnlyReason(body);
  if (readOnly) throw new EqConfigError(readOnly);
  const filters = Array.isArray(edit && edit.filters) ? edit.filters : [];
  if (filters.length > MAX_FILTERS) throw new EqConfigError(`at most ${MAX_FILTERS} filters`);
  const preamp = clamp(finite(edit && edit.preamp) ? edit.preamp : 0, -60, 30);

  const block = [`Preamp: ${fmt(preamp, 1)} dB`, ...filters.map((f, i) => `Filter ${i + 1}: ${formatFilter(f)}`)];
  const kept = [];
  let at = -1;
  for (const line of lines) {
    if (PREAMP_LINE.test(line) || FILTER_LINE.test(line)) {
      if (at < 0) at = kept.length;
    } else {
      kept.push(line);
    }
  }
  kept.splice(at < 0 ? 0 : at, 0, ...block);
  return bom + kept.join(eol);
}

module.exports = { buildConfig, readOnlyReason, EqConfigError };
