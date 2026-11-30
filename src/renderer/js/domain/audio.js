// Audio endpoints and sessions: labels and classification.
import { findCatalogByProc } from './software-catalog.js';

// Windows endpoint form factor -> [lucide icon, label]
const FORM_FACTORS = {
  0: ['Network', 'Network device'],
  1: ['Speaker', 'Speakers'],
  2: ['Cable', 'Line connector'],
  3: ['Headphones', 'Headphones'],
  4: ['Mic', 'Microphone'],
  5: ['Headset', 'Headset'],
  6: ['Phone', 'Handset'],
  7: ['Cable', 'Digital (passthrough)'],
  8: ['Cable', 'S/PDIF'],
  9: ['Monitor', 'HDMI / DisplayPort'],
  10: ['AudioLines', 'Unknown type'],
};

export const devTitle = (d) => d.desc || d.name || 'Unknown device';
export const deviceIcon = (d) => (FORM_FACTORS[d.formFactor] || [d.flow === 'capture' ? 'Mic' : 'AudioLines'])[0];
export const deviceKindLabel = (d) => (FORM_FACTORS[d.formFactor] || [null, d.flow === 'capture' ? 'Input' : 'Output'])[1];

export function busLabel(bus) {
  switch ((bus || '').toUpperCase()) {
    case 'HDAUDIO': return 'HD Audio (onboard)';
    case 'USB': return 'USB';
    case 'BTHENUM':
    case 'BTHHFENUM':
    case 'BTHLEDEVICE': return 'Bluetooth';
    case 'SWD':
    case 'ROOT':
    case 'MMDEVAPI': return 'Virtual';
    default: return bus || '-';
  }
}

const channelLabel = (n) => ({ 1: 'Mono', 2: 'Stereo', 4: 'Quad', 6: '5.1', 8: '7.1' })[n] || `${n} channels`;

export function formatLabel(d) {
  if (!d.rate) return '-';
  const khz = d.rate % 1000 ? (d.rate / 1000).toFixed(1) : d.rate / 1000;
  return `${khz} kHz · ${d.bits}-bit${d.float ? ' float' : ''} · ${channelLabel(d.channels)}`;
}

export function sessionName(s) {
  if (s.system) return 'System sounds';
  if (s.display && !s.display.startsWith('@')) return s.display;
  if (s.desc) return s.desc;
  const cat = findCatalogByProc(s.proc);
  if (cat) return cat.name;
  return s.proc || `PID ${s.pid}`;
}

// Metering streams of this app's own helper (also from other running copies of the app).
export const isOwnHelperSession = (s) => /^(NenadHelper|AudioHelper)$/i.test(s.proc || '');
