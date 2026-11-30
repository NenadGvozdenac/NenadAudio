// Pictures of peripherals on the battery cards: official product photos for known devices,
// drawn illustrations for everything else. The glow is tinted by the battery colour (--bat).
import { esc } from '../core/dom.js';

// Official product photos (transparent PNGs in src/renderer/assets/devices).
const PHOTOS = [
  { match: /G502 X PLUS/i, src: 'assets/devices/logitech-g502-x-plus.png' },
  { match: /Keychron V1 Max/i, src: 'assets/devices/keychron-v1-max.png' },
  { match: /Galaxy S25 Ultra/i, src: 'assets/devices/samsung-galaxy-s25-ultra.png' },
  { match: /DualSense/i, src: 'assets/devices/sony-dualsense.png' },
];

// Shared gradients; every illustration uses viewBox 0 0 320 220.
const DEFS = `<defs>
  <linearGradient id="devShell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d3546"/><stop offset="1" stop-color="#141924"/></linearGradient>
  <linearGradient id="devShellSide" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a4357"/><stop offset="0.5" stop-color="#202634"/><stop offset="1" stop-color="#11151d"/></linearGradient>
  <linearGradient id="devEdge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.24"/><stop offset="1" stop-color="#fff" stop-opacity="0.03"/></linearGradient>
  <linearGradient id="devKey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3141"/><stop offset="1" stop-color="#191e29"/></linearGradient>
  <linearGradient id="devScreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2a44"/><stop offset="0.55" stop-color="#151b2b"/><stop offset="1" stop-color="#241a3d"/></linearGradient>
  <radialGradient id="devShine" cx="0.35" cy="0.25" r="0.7"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>`;

const svg = (body) => `<svg class="dev-art" viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg">${DEFS}${body}</svg>`;

function mouseSvg() {
  const body = 'M160 14 C 207 14 229 50 231 96 C 233 152 214 202 160 206 C 106 202 87 152 89 96 C 91 50 113 14 160 14 Z';
  return svg(`
    <ellipse class="dev-glow" cx="160" cy="118" rx="86" ry="96"/>
    <ellipse cx="160" cy="212" rx="70" ry="6" fill="#000" opacity="0.45"/>
    <path d="${body}" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <path d="${body}" fill="url(#devShine)"/>
    <path d="M94 98 Q 160 116 226 98" fill="none" stroke="#0b0e14" stroke-width="2.5" opacity="0.8"/>
    <path d="M160 16 L 160 104" stroke="#0b0e14" stroke-width="2.5" opacity="0.8"/>
    <rect x="151" y="36" width="18" height="40" rx="9" fill="#0d1118" stroke="#ffffff" stroke-opacity="0.12"/>
    ${[44, 50, 56, 62, 68].map((y) => `<line x1="154" x2="166" y1="${y}" y2="${y}" stroke="#5b667c" stroke-width="1.6" stroke-linecap="round"/>`).join('')}
    <rect x="155" y="84" width="10" height="10" rx="3" fill="#1a1f2b" stroke="#ffffff" stroke-opacity="0.1"/>
    <rect x="86" y="104" width="7" height="22" rx="3.5" fill="#1a1f2b" stroke="#ffffff" stroke-opacity="0.1"/>
    <rect x="86" y="130" width="7" height="22" rx="3.5" fill="#1a1f2b" stroke="#ffffff" stroke-opacity="0.1"/>
    <circle class="dev-led" cx="160" cy="152" r="11" fill="none" stroke-width="3"/>
    <circle class="dev-led-fill" cx="160" cy="152" r="3.5"/>`);
}

function keyboardSvg() {
  // 75 % layout, key widths in units; 0.25 = gap
  const rows = [
    [1, 0.25, 1, 1, 1, 1, 0.25, 1, 1, 1, 1, 0.25, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2],
    [1.5, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5],
    [1.75, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2.25],
    [2.25, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.75, 1],
    [1.25, 1.25, 1.25, 6.25, 1, 1, 1, 1, 1, 1],
  ];
  const x0 = 34, x1 = 268, y0 = 66, rowH = 18.5, keyH = 15.5;
  const keys = [];
  rows.forEach((row, r) => {
    const u = (x1 - x0) / row.reduce((a, b) => a + b, 0);
    let x = x0;
    row.forEach((w, i) => {
      if (w === 0.25) {
        x += w * u;
        return;
      }
      const accent = (r === 0 && i === 0) || (r === 2 && i === row.length - 1) || (r === 1 && i === row.length - 1);
      keys.push(`<rect x="${(x + 1.2).toFixed(1)}" y="${(y0 + r * rowH).toFixed(1)}" width="${(w * u - 2.4).toFixed(1)}" height="${keyH}" rx="3" fill="${accent ? 'url(#devAccentKey)' : 'url(#devKey)'}" stroke="#ffffff" stroke-opacity="0.07"/>`);
      x += w * u;
    });
  });
  const knobTicks = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return `<line x1="${(284 + Math.cos(a) * 7).toFixed(1)}" y1="${(74 + Math.sin(a) * 7).toFixed(1)}" x2="${(284 + Math.cos(a) * 9.5).toFixed(1)}" y2="${(74 + Math.sin(a) * 9.5).toFixed(1)}" stroke="#0b0e14" stroke-width="1.2"/>`;
  }).join('');
  return svg(`
    <defs><linearGradient id="devAccentKey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2574c"/><stop offset="1" stop-color="#a23a33"/></linearGradient></defs>
    <ellipse class="dev-glow" cx="160" cy="126" rx="150" ry="62"/>
    <ellipse cx="160" cy="190" rx="140" ry="6" fill="#000" opacity="0.45"/>
    <rect x="18" y="52" width="284" height="132" rx="14" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <rect x="18" y="52" width="284" height="132" rx="14" fill="url(#devShine)"/>
    <rect x="28" y="60" width="264" height="118" rx="8" fill="#0c1017"/>
    ${keys.join('')}
    <circle cx="284" cy="74" r="10" fill="url(#devShellSide)" stroke="#000" stroke-opacity="0.4"/>
    ${knobTicks}
    <rect class="dev-led-fill" x="272" y="92" width="24" height="3" rx="1.5"/>`);
}

function phoneSvg() {
  return svg(`
    <ellipse class="dev-glow" cx="160" cy="110" rx="70" ry="102"/>
    <ellipse cx="160" cy="214" rx="50" ry="5" fill="#000" opacity="0.45"/>
    <rect x="113" y="8" width="94" height="202" rx="20" fill="url(#devShellSide)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <rect x="118" y="13" width="84" height="192" rx="16" fill="url(#devScreen)"/>
    <rect x="118" y="13" width="84" height="192" rx="16" fill="url(#devShine)"/>
    <circle cx="160" cy="24" r="3.2" fill="#05070b"/>
    <rect class="dev-led-fill" x="141" y="86" width="38" height="18" rx="4" opacity="0.9"/>
    <rect x="179" y="91" width="3" height="8" rx="1.2" fill="#5f6779"/>
    ${[130, 140, 150].map((y, i) => `<rect x="134" y="${y}" width="${52 - i * 14}" height="4" rx="2" fill="#fff" opacity="0.10"/>`).join('')}
    <rect x="145" y="194" width="30" height="3" rx="1.5" fill="#fff" opacity="0.35"/>
    <rect x="109" y="56" width="4" height="22" rx="2" fill="#2b3242"/>
    <rect x="207" y="48" width="4" height="34" rx="2" fill="#2b3242"/>`);
}

function headsetSvg() {
  return svg(`
    <ellipse class="dev-glow" cx="160" cy="120" rx="110" ry="90"/>
    <ellipse cx="160" cy="212" rx="90" ry="6" fill="#000" opacity="0.45"/>
    <path d="M84 132 C 84 46 236 46 236 132" fill="none" stroke="url(#devShellSide)" stroke-width="16" stroke-linecap="round"/>
    <path d="M92 118 C 96 62 224 62 228 118" fill="none" stroke="#0c1017" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
    <rect x="62" y="112" width="52" height="84" rx="24" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <rect x="206" y="112" width="52" height="84" rx="24" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <circle class="dev-led" cx="88" cy="154" r="9" fill="none" stroke-width="2.6"/>
    <circle class="dev-led" cx="232" cy="154" r="9" fill="none" stroke-width="2.6"/>`);
}

function genericSvg() {
  return svg(`
    <ellipse class="dev-glow" cx="160" cy="110" rx="80" ry="80"/>
    <circle cx="160" cy="110" r="64" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <path class="dev-led" d="M146 84 L 176 110 L 160 124 L 160 80 L 176 94 L 146 120" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`);
}

const DRAWINGS = { mouse: mouseSvg, keyboard: keyboardSvg, phone: phoneSvg, headset: headsetSvg };

export function deviceVisual(p) {
  const photo = PHOTOS.find((d) => d.match.test(p.name));
  if (!photo) return (DRAWINGS[p.kind] || genericSvg)();
  return `<div class="dev-photo-glow"></div><img class="dev-photo ${p.kind}" src="${photo.src}" alt="${esc(p.name)}" draggable="false">`;
}
