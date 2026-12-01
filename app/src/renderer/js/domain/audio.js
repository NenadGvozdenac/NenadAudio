// Audio endpoints and sessions: labels and classification.
import { findCatalogByProc } from './software-catalog.js';

// Kind of audio endpoint -> [lucide icon, label]
const KINDS = {
  network: ['Network', 'Network device'],
  speakers: ['Speaker', 'Speakers'],
  line: ['Cable', 'Line connector'],
  headphones: ['Headphones', 'Headphones'],
  microphone: ['Mic', 'Microphone'],
  headset: ['Headset', 'Headset'],
  handset: ['Phone', 'Handset'],
  digital: ['Cable', 'Digital (S/PDIF)'],
  display: ['Monitor', 'HDMI / DisplayPort'],
  card: ['Cpu', 'Sound card'],
  camera: ['Webcam', 'Camera'],
  unknown: ['AudioLines', 'Unknown type'],
};

// Windows endpoint form factor reported by the driver
const FORM_FACTOR_KIND = ['network', 'speakers', 'line', 'headphones', 'microphone', 'headset', 'handset', 'digital', 'digital', 'display', 'unknown'];

// Icons in mmres.dll by index, as picked under Sound control panel > Properties > Change Icon.
// The user's choice wins over the driver's form factor (a jack reported as "Speakers" may have headphones).
const MMRES_ICON_KIND = {
  0: 'speakers', 1: 'speakers', 2: 'headphones', 3: 'line', 4: 'digital', 5: 'microphone', 6: 'headset',
  7: 'handset', 8: 'display', 9: 'card', 10: 'speakers', 11: 'camera', 12: 'microphone', 13: 'speakers',
  14: 'headphones', 15: 'speakers', 16: 'headphones', 17: 'handset',
};

export function deviceKind(d) {
  const m = /mmres\.dll,(\d+)$/i.exec(d.iconPath || ''); // negative values are driver defaults
  if (m && MMRES_ICON_KIND[m[1]]) return MMRES_ICON_KIND[m[1]];
  return FORM_FACTOR_KIND[d.formFactor] || (d.flow === 'capture' ? 'microphone' : 'unknown');
}

export const isHeadphones = (d) => ['headphones', 'headset'].includes(deviceKind(d));

export const devTitle = (d) => d.desc || d.name || 'Unknown device';
export const deviceIcon = (d) => KINDS[deviceKind(d)][0];
export const deviceKindLabel = (d) => KINDS[deviceKind(d)][1];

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
