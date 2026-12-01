// Software & effects: signal path, Equalizer APO, APO effects per device and detected audio software.
import { esc, icon } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { devTitle, deviceIcon } from '../../domain/audio.js';
import { apoChainOf, defaultDevice, deviceByKey, devices, software } from '../../state/selectors.js';
import { apoChips } from '../../components/audio-bits.js';
import { signalChain } from './signal-chain.js';
import { equalizerCard } from './equalizer.js';

const APO_HELP = 'APOs (Audio Processing Objects) are effects Windows loads into the audio engine for each device. <b>SFX</b> is applied per stream, <b>MFX</b> per mode, <b>EFX</b> to the whole device after mixing. A <b>+</b> marks a composite (multi-APO) slot. Struck-through effects are not applied.';

// Where a program has audio: one row per device with its sessions, plus devices running its effects.
function usageRows(x) {
  const rows = [];
  const byDevice = new Map();
  for (const s of x.sess) {
    const e = byDevice.get(s.devKey) || { active: false };
    e.active = e.active || s.state === 1;
    byDevice.set(s.devKey, e);
  }
  for (const [key, e] of byDevice) {
    const d = deviceByKey(key);
    if (!d) continue;
    const isOut = d.flow === 'render';
    const status = e.active ? '<span class="chip ok" style="margin-left:auto"><span class="pulse-dot"></span>active</span>' : '<span class="chip" style="margin-left:auto">silent</span>';
    rows.push(`<div class="where-row">${icon(isOut ? 'Speaker' : 'Mic', 14)}<span>${isOut ? 'Output' : 'Input'}: <b>${esc(devTitle(d))}</b></span>${status}</div>`);
  }
  for (const d of x.apoDevs) {
    const slots = apoChainOf(d).filter((a) => x.c.apo.test(`${a.name || ''} ${a.dll || ''}`)).map((a) => a.slot);
    rows.push(`<div class="where-row">${icon('Sparkles', 14)}<span>Effects on: <b>${esc(devTitle(d))}</b></span><span class="chip rtk" style="margin-left:auto">${slots.join(' · ')}</span></div>`);
  }
  return rows;
}

function softwareCard(x) {
  const { c } = x;
  const chips = [];
  if (x.installed) chips.push(`<span class="chip">${icon('Package', 12)} Installed${x.version ? ' v' + esc(x.version) : ''}</span>`);
  if (x.running) chips.push('<span class="chip ok"><span class="pulse-dot"></span>Running</span>');
  const rows = usageRows(x);
  return `<div class="card soft-card">
    <div class="card-head">
      <div class="tile">${icon(c.icon || 'Package', 20)}</div>
      <div class="titles"><h3>${esc(c.name)}</h3><div class="sub">${esc(c.kind)}</div></div>
    </div>
    <div class="chips">${chips.join('')}</div>
    <p>${esc(c.desc)}</p>
    ${rows.length ? `<div class="where">${rows.join('')}</div>` : '<span class="muted-text">Not using any audio device right now</span>'}
    ${c.open ? `<div class="foot"><button class="btn sm" data-action="open" data-target="${c.open}">${icon('ExternalLink', 13)} Open</button></div>` : ''}
  </div>`;
}

function effectsPerDevice() {
  return [...devices('render'), ...devices('capture')]
    .map((d) => `<div class="inactive-row device-fx-row">${icon(deviceIcon(d), 16)}<span class="name">${esc(devTitle(d))}</span><span class="iface">${esc(d.iface || '')}</span><div class="chips">${apoChips(d)}</div></div>`)
    .join('');
}

const inUse = (x) => x.sess.length + x.apoDevs.length > 0;

export function softwareView() {
  const found = software().sort((a, b) => inUse(b) - inUse(a) || b.running - a.running || a.c.name.localeCompare(b.c.name));
  return `
    <div class="page-head">
      <div><h1>Software &amp; effects</h1><p>Audio programs on this computer, where they are active and how they change the sound</p></div>
      <div class="actions">${store.state && !store.state.admin ? `<button class="btn" data-action="admin">${icon('Shield', 15)} Check as administrator</button>` : ''}</div>
    </div>
    <div class="section-title" style="margin-top:0">How audio reaches the active output</div>
    <div class="card">${signalChain(defaultDevice('render'))}</div>
    <div class="section-title">Equalizer</div>
    ${equalizerCard()}
    <div class="section-title">Effects (APO) per device</div>
    <div class="inactive-list">${effectsPerDevice()}</div>
    <div class="notice info" style="margin-top:10px">${icon('Info', 16)}<div>${APO_HELP}</div></div>
    <div class="section-title">Audio software found</div>
    ${found.length ? `<div class="grid soft">${found.map(softwareCard).join('')}</div>` : '<div class="empty">Scanning installed programs...</div>'}`;
}
