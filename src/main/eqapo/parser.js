// Parser for Equalizer APO configuration files (config.txt and anything it includes).
const fs = require('fs');
const path = require('path');

function num(re, s) {
  const m = re.exec(s);
  return m ? parseFloat(m[1]) : null;
}

function parseFilter(body) {
  // e.g. "ON PK Fc 105 Hz Gain 5.5 dB Q 0.71", "ON LS 6dB Fc 100 Hz Gain 3 dB"
  const m = /^(ON|OFF)\s+([A-Z]+(?:\s+\d+\s*dB)?)\s*(.*)$/i.exec(body.trim());
  if (!m) return null;
  let fc = num(/Fc\s+([\d.]+)\s*Hz/i, m[3]);
  const fcK = num(/Fc\s+([\d.]+)\s*kHz/i, m[3]);
  if (fc == null && fcK != null) fc = fcK * 1000;
  return {
    on: m[1].toUpperCase() === 'ON',
    type: m[2].toUpperCase().replace(/\s+/g, ' '),
    fc,
    gain: num(/Gain\s+(-?[\d.]+)\s*dB/i, m[3]),
    q: num(/(?:^|\s)Q\s+([\d.]+)/i, m[3]),
    bw: num(/BW\s+Oct\s+([\d.]+)/i, m[3]),
  };
}

function parseFile(configDir, file, depth, out, device) {
  const full = path.isAbsolute(file) ? file : path.join(configDir, file);
  let text;
  try {
    text = fs.readFileSync(full, 'utf8');
  } catch (err) {
    out.errors.push(`${file}: ${err.code || err.message}`);
    return;
  }
  const stat = fs.statSync(full);
  out.files.push({ file: path.relative(configDir, full) || file, modified: stat.mtimeMs, text: depth === 0 ? text : undefined });

  let currentDevice = device;
  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([A-Za-z]+)(?:\s*\d+)?\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const cmd = m[1].toLowerCase();
    const body = m[2];
    // top: written in config.txt itself, which is the part the curve editor changes
    const src = { file: path.basename(full), device: currentDevice, top: depth === 0 };
    switch (cmd) {
      case 'preamp': {
        const v = num(/(-?[\d.]+)\s*dB/i, body);
        if (v != null) out.preamps.push({ ...src, gain: v });
        break;
      }
      case 'filter': {
        const f = parseFilter(body);
        if (f) out.filters.push({ ...src, ...f, label: line.split(':')[0].trim(), raw: body.trim() });
        break;
      }
      case 'graphiceq': {
        const pts = body.split(';').map((p) => p.trim().split(/\s+/).map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite));
        if (pts.length) out.graphic.push({ ...src, points: pts.map(([f, g]) => ({ f, g })) });
        break;
      }
      case 'device':
        currentDevice = body.trim() || null;
        out.devices.push(body.trim());
        break;
      case 'include':
        if (depth < 5) {
          for (const inc of body.split(';').map((s) => s.trim()).filter(Boolean)) {
            parseFile(path.dirname(full), inc, depth + 1, out, currentDevice);
          }
        }
        break;
      default:
        out.other.push({ ...src, line });
    }
  }
}

function readEqApoConfig(configDir) {
  const out = { configDir, files: [], preamps: [], filters: [], graphic: [], devices: [], other: [], errors: [] };
  if (!configDir) {
    out.errors.push('Equalizer APO not found');
    return out;
  }
  parseFile(configDir, 'config.txt', 0, out, null);
  return out;
}

module.exports = { readEqApoConfig };
