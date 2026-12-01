// Battery graphic and the battery card of a peripheral.
import { esc, icon } from '../core/dom.js';
import { fmtHours } from '../domain/format.js';
import { batteryColor, isPhoneLinkStale, KIND_ICON, KIND_LABEL } from '../domain/peripherals.js';
import { deviceVisual } from './device-art.js';

export function batterySvg(pct, charging) {
  const fillW = pct == null ? 0 : Math.max(3, Math.round((108 * Math.min(100, pct)) / 100));
  const col = batteryColor(pct);
  return `<svg class="battery-art" viewBox="0 0 140 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="batShell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3344"/><stop offset="1" stop-color="#151a25"/></linearGradient>
      <linearGradient id="batGloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>
    </defs>
    <rect x="2" y="4" width="124" height="56" rx="12" fill="url(#batShell)" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/>
    <rect x="128" y="22" width="9" height="20" rx="4" fill="#3a4356"/>
    ${pct == null ? '' : `<rect class="bat-fill" x="10" y="12" width="${fillW}" height="40" rx="7" fill="${col}"/>
    <rect x="10" y="12" width="${fillW}" height="40" rx="7" fill="url(#batGloss)"/>`}
    ${pct == null ? '<text x="64" y="41" text-anchor="middle" font-size="22" font-weight="700" fill="#5f6779" font-family="Segoe UI, sans-serif">?</text>' : ''}
    ${charging ? '<path d="M70 14 L56 35 H66 L60 52 L76 29 H66 Z" fill="#fff" stroke="#0a0c11" stroke-width="2" stroke-linejoin="round"/>' : ''}
  </svg>`;
}

const LEARNING_HINT = 'The app measures how fast the battery drops. It needs about 30 minutes of use and a 2 % drop since the last charge, then shows the time left.';

function statusChips(p) {
  if (p.pct == null) return [`<span class="chip warn">${icon('CircleHelp', 12)} Level not available</span>`];
  const chips = [];
  if (p.charging) chips.push(`<span class="chip ok">${icon('Zap', 12)} ${p.full ? 'Fully charged' : 'Charging'}</span>`);
  else if (p.critical || p.pct <= 15) chips.push(`<span class="chip bad">${icon('BatteryLow', 12)} Low, charge soon</span>`);
  if (p.hours != null && !p.charging) {
    const title = p.basisHours != null
      ? `Estimated from ${fmtHours(p.basisHours).replace('about ', '')} of your usage since the last charge`
      : 'Reported by the device';
    chips.push(`<span class="chip" title="${esc(title)}">${icon('Clock', 12)} ${fmtHours(p.hours)} left</span>`);
  } else if (p.learning && !p.charging) {
    chips.push(`<span class="chip" title="${LEARNING_HINT}">${icon('Hourglass', 12)} Estimating time left...</span>`);
  }
  if (p.hours != null && p.charging) chips.push(`<span class="chip">${icon('Clock', 12)} ${fmtHours(p.hours)} of use at this level</span>`);
  return chips;
}

function readingTime(ms) {
  const d = new Date(ms);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${time}`;
}

// Phone Link only refreshes the phone battery while its window is open.
function phoneLinkRow(p) {
  if (p.phoneLinkAt == null) return '';
  const stale = isPhoneLinkStale(p);
  const when = stale
    ? `<span class="chip warn" title="Phone Link only updates the level while it is open, so the phone may be lower now">${icon('Clock', 12)} Phone Link reading from ${readingTime(p.phoneLinkAt)}</span>`
    : `<span class="chip">${icon('RefreshCw', 12)} Phone Link at ${readingTime(p.phoneLinkAt)}</span>`;
  return `<div class="bat-actions">${when}
    <button class="btn sm ${stale ? 'primary' : ''}" data-action="open" data-target="phone-link" title="Phone Link syncs the phone when it opens; the new level shows up here right away">${icon('Smartphone', 13)} Open Phone Link to refresh</button>
  </div>`;
}

export function batteryCard(p) {
  const col = batteryColor(p.pct);
  return `<div class="card stage-card bat-card ${p.pct == null ? 'unknown' : ''} ${p.charging ? 'charging' : ''}" style="--bat:${col}">
    <div class="stage-top">
      <div class="eyebrow">${icon(KIND_ICON[p.kind] || 'Bluetooth', 12)} ${KIND_LABEL[p.kind] || 'Device'}</div>
      <span class="chip">${esc(p.source)}</span>
    </div>
    <div class="stage-art bat-art">${deviceVisual(p)}</div>
    <div class="stage-title"><h2>${esc(p.name)}</h2></div>
    <div class="bat-main">
      ${batterySvg(p.pct, p.charging)}
      <div class="bat-pct" style="color:${col}">${p.pct != null ? `${p.pct}<small>%</small>` : '-'}</div>
    </div>
    <div class="chips center">${statusChips(p).join('')}</div>
    ${phoneLinkRow(p)}
    ${p.note ? `<p class="bat-note">${esc(p.note)}</p>` : ''}
  </div>`;
}
