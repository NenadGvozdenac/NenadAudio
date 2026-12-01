// Overview: the active output and input, drawn as a speaker and a microphone, with a device switcher.
import { esc, icon } from '../core/dom.js';
import { busLabel, devTitle, deviceIcon, formatLabel, isHeadphones } from '../domain/audio.js';
import { apoChainOf, defaultDevice, devices } from '../state/selectors.js';
import { meterRows, scaleRow } from '../components/meters.js';
import { volumeRow } from '../components/volume.js';
import { headphonesSvg, micSvg, speakerSvg } from '../components/audio-art.js';

function deviceSwitcher(flow, current) {
  const list = devices(flow).sort((a, b) => devTitle(a).localeCompare(devTitle(b)));
  const isOut = flow === 'render';
  const label = isOut ? 'Switch output' : 'Switch input';
  if (list.length < 2 && current) {
    return `<div class="switcher"><div class="eyebrow">${icon('ArrowLeftRight', 12)} ${label}</div><span class="muted-text">This is the only active ${isOut ? 'output' : 'input'}. Connect or enable another device to switch.</span></div>`;
  }
  const options = list.map((d) => {
    const cur = current && d.id === current.id;
    return `<button class="dev-option ${cur ? 'current' : ''}" ${cur ? 'disabled' : `data-action="default" data-role="all" data-id="${esc(d.id)}"`} title="${cur ? 'Currently active' : 'Make this the active ' + (isOut ? 'output' : 'input')}">
        <span class="opt-icon">${icon(deviceIcon(d), 18)}</span>
        <span class="opt-text"><b>${esc(devTitle(d))}</b><small>${esc(d.iface || '')} · ${esc(formatLabel(d))}</small></span>
        ${cur ? `<span class="opt-state">${icon('CircleCheck', 18)} Active</span>` : `<span class="opt-state go">Use ${icon('ChevronRight', 16)}</span>`}
      </button>`;
  });
  return `<div class="switcher"><div class="eyebrow">${icon('ArrowLeftRight', 12)} ${label}</div><div class="dev-options">${options.join('')}</div></div>`;
}

function stageChips(d, isOut) {
  const v = Math.round((d.volume || 0) * 100);
  const chips = [`<span class="chip">${icon('AudioLines', 12)} ${esc(formatLabel(d))}</span>`, `<span class="chip">${icon('Plug', 12)} ${esc(busLabel(d.bus))}</span>`];
  const vendors = [...new Map(apoChainOf(d).filter((a) => !a.ignored && a.cls !== 'win').map((a) => [a.vendor, a])).values()];
  vendors.forEach((a) => chips.push(`<span class="chip ${a.cls}">${icon('Sparkles', 12)} ${esc(a.vendor)}</span>`));
  if (!isOut && v < 25 && !d.mute) chips.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Low microphone level (${v}%)</span>`);
  if (d.mute) chips.push(`<span class="chip bad">${icon('VolumeX', 12)} Muted</span>`);
  if (!isOut && !d.monitoring) chips.push(`<button class="chip chip-btn" data-action="inputmon-on" title="Show the live microphone level. Windows will show the microphone as in use while this is on.">${icon('EyeOff', 12)} Input metering off · turn on</button>`);
  return chips;
}

function stageCard(d, flow) {
  const isOut = flow === 'render';
  // the output is drawn as headphones when Windows has a headphone or headset icon for it
  const art = !isOut ? micSvg() : d && isHeadphones(d) ? headphonesSvg() : speakerSvg();
  const title = isOut ? 'Active output' : 'Active input';
  if (!d) {
    return `<div class="card stage-card">
      <div class="eyebrow">${title}</div>
      <div class="stage-art off">${art}</div>
      <div class="stage-title"><h2>No ${isOut ? 'output' : 'input'} active</h2></div>
      ${deviceSwitcher(flow, null)}
    </div>`;
  }
  const v = Math.round((d.volume || 0) * 100);
  return `<div class="card stage-card is-default ${d.mute ? 'is-muted' : ''}" data-mutecard="d${d.key}">
    <div class="stage-top">
      <div class="eyebrow">${icon(deviceIcon(d), 12)} ${title}</div>
      <div class="stage-vol"><span class="readout" data-db="d${d.key}">-∞ dB</span></div>
    </div>
    <div class="stage-art" data-glow="d${d.key}">${art}</div>
    <div class="stage-title">
      <h2>${esc(devTitle(d))}</h2>
      <div class="sub">${esc(d.iface || '')}</div>
    </div>
    <div class="chips center">${stageChips(d, isOut).join('')}</div>
    <div>${meterRows(d, 'lg')}${scaleRow()}</div>
    <div class="stage-volume">
      ${volumeRow('dev', d)}
      <div class="big-number"><div class="v"><span data-bigpct="d${d.key}">${v}</span><small>%</small></div><div class="db" data-voldb="d${d.key}">${d.volumeDb != null ? d.volumeDb.toFixed(1) + ' dB' : ''}</div></div>
    </div>
    ${deviceSwitcher(flow, d)}
  </div>`;
}

export function overviewView() {
  return `
    <div class="page-head">
      <div><h1>Overview</h1><p>Your active audio output and input. Pick another device below a card to switch.</p></div>
      <div class="actions">
        <button class="btn" data-action="open" data-target="sound-settings">${icon('Settings2', 15)} Windows sound</button>
        <button class="btn" data-action="open" data-target="volume-mixer">${icon('SlidersHorizontal', 15)} Volume mixer</button>
      </div>
    </div>
    <div class="grid stage">${stageCard(defaultDevice('render'), 'render')}${stageCard(defaultDevice('capture'), 'capture')}</div>`;
}
