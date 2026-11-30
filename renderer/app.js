'use strict';

// ====================================================================== helpers

const ICONS = window.lucide.icons || window.lucide;
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function icon(name, size = 18, cls = '') {
  const node = ICONS[name];
  if (!node) return '';
  const inner = node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('');
  return `<svg class="i ${cls}" xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

const plural = (n, one, many) => (n === 1 ? one : many);

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const S = {
  state: null,
  inv: null,
  icons: {},
  eq: null,
  view: 'overview',
  helper: false,
  showInactiveApps: false,
  sig: '',
};

// ====================================================================== derived data

const FF = {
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

const allDevices = () => (S.state ? S.state.devices : []);
const devices = (flow, onlyActive = true) => allDevices().filter((d) => d.flow === flow && (!onlyActive || d.state === 1));
const devByKey = (key) => allDevices().find((d) => d.key === key);
// Hide the metering streams of Nenad Utility's own helper (also from other running copies of the app).
const sessions = () => (S.state ? S.state.sessions.filter((s) => !/^AudioHelper$/i.test(s.proc || '')) : []);
const sessByKey = (key) => sessions().find((s) => s.key === key);
const isDefault = (d, role = 'console') => !!S.state && S.state.defaults[`${d.flow}.${role}`] === d.id;
const defaultDev = (flow) => S.state && allDevices().find((d) => d.id === S.state.defaults[`${flow}.console`]);
const devTitle = (d) => d.desc || d.name || 'Unknown device';
const ffIcon = (d) => (FF[d.formFactor] || [d.flow === 'capture' ? 'Mic' : 'AudioLines'])[0];
const ffLabel = (d) => (FF[d.formFactor] || [null, d.flow === 'capture' ? 'Input' : 'Output'])[1];

function busLabel(bus) {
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

const chLabel = (n) => ({ 1: 'Mono', 2: 'Stereo', 4: 'Quad', 6: '5.1', 8: '7.1' })[n] || `${n} channels`;

function fmtLabel(d) {
  if (!d.rate) return '-';
  const khz = d.rate % 1000 ? (d.rate / 1000).toFixed(1) : d.rate / 1000;
  return `${khz} kHz · ${d.bits}-bit${d.float ? ' float' : ''} · ${chLabel(d.channels)}`;
}

const SLOT_INFO = {
  LFX: ['Pre-mix (LFX)', 0],
  SFX: ['Per stream (SFX)', 0],
  MFX: ['Per mode (MFX)', 1],
  GFX: ['Post-mix (GFX)', 2],
  EFX: ['Per endpoint (EFX)', 2],
};

function apoVendor(a) {
  const s = `${a.name || ''} ${a.dll || ''}`;
  if (/equalizerapo/i.test(s)) return { vendor: 'Equalizer APO', cls: 'eq' };
  if (/rtkapo|rltkapo|realtek/i.test(s)) return { vendor: 'Realtek', cls: 'rtk' };
  if (/dolby/i.test(s)) return { vendor: 'Dolby', cls: 'accent' };
  if (/nahimic|a-volute/i.test(s)) return { vendor: 'Nahimic', cls: 'accent' };
  if (/\bdts/i.test(s)) return { vendor: 'DTS', cls: 'accent' };
  if (/nvidia/i.test(s)) return { vendor: 'NVIDIA', cls: 'accent' };
  if (/voca|studio ?effects/i.test(s)) return { vendor: 'Windows Studio Effects', cls: 'win' };
  if (/WMALFXGFXDSP|^WM |\\windows\\system32\\[^\\]+$/i.test(s)) return { vendor: 'Windows', cls: 'win' };
  return { vendor: a.name || a.clsid, cls: '' };
}

// Is Equalizer APO really processing audio? true / false / null (not verified yet).
// Source 1: modules loaded in audiodg.exe (needs admin). Source 2: the tone test (no admin).
function eqLoaded() {
  const dg = S.state && S.state.audiodg;
  if (dg) return dg.some((m) => /equalizerapo/i.test(m));
  const t = S.eqTest;
  if (t && t.verdict === 'active') return true;
  if (t && t.verdict === 'inactive') return false;
  return null;
}

function eqVerifiedBy() {
  if (S.state && S.state.audiodg) return 'audiodg';
  if (S.eqTest && (S.eqTest.verdict === 'active' || S.eqTest.verdict === 'inactive')) return 'tone';
  return null;
}

// Ordered APO chain for a device. "ignored" marks effects known not to run: audio enhancements are
// off for the device, or Equalizer APO was verified as not loaded.
function apoChain(d) {
  const loaded = eqLoaded();
  return d.apos
    .map((a) => {
      const v = apoVendor(a);
      let ignored = d.sysFxDisabled === 1;
      if (v.cls === 'eq' && loaded === false) ignored = true;
      return { ...a, ...v, ignored };
    })
    .sort((x, y) => (SLOT_INFO[x.slot] || ['', 9])[1] - (SLOT_INFO[y.slot] || ['', 9])[1] || (x.composite ? 1 : 0) - (y.composite ? 1 : 0));
}

function eqStatus() {
  const eq = S.state && S.state.eqapo;
  if (!eq) return null;
  const perDev = allDevices()
    .filter((d) => eq.devices.includes(d.guid))
    .map((d) => {
      const mine = apoChain(d).filter((a) => a.cls === 'eq');
      return { d, registered: mine.length > 0, ignored: mine.length > 0 && mine.every((a) => a.ignored), slots: mine.map((a) => a.slot) };
    });
  return { eq, perDev, loaded: eqLoaded() };
}

function sessName(s) {
  if (s.system) return 'System sounds';
  if (s.display && !s.display.startsWith('@')) return s.display;
  if (s.desc) return s.desc;
  const cat = window.findCatalogByProc(s.proc);
  if (cat) return cat.name;
  return s.proc || `PID ${s.pid}`;
}

function sessTile(s, cls = '') {
  if (s.system) return `<div class="tile muted ${cls}">${icon('Bell', 20)}</div>`;
  const png = s.path && S.icons[s.path];
  if (png) return `<div class="tile muted ${cls}"><img src="data:image/png;base64,${png}" alt=""></div>`;
  return `<div class="tile muted letter ${cls}">${esc(sessName(s).charAt(0).toUpperCase())}</div>`;
}

function miniApp(s) {
  const png = s.path && S.icons[s.path];
  const img = png ? `<img src="data:image/png;base64,${png}" alt="">` : `<span class="ph">${esc(sessName(s).charAt(0))}</span>`;
  return `<span class="mini-app ${s.state === 1 ? 'active' : ''}" title="${s.state === 1 ? 'Currently playing / recording' : 'Session open, currently silent'}">${img}${esc(sessName(s))}</span>`;
}

const sessionsOn = (devKey) =>
  sessions()
    .filter((s) => s.devKey === devKey)
    .sort((a, b) => (b.state === 1) - (a.state === 1) || sessName(a).localeCompare(sessName(b)));

function detectSoftware() {
  const progs = (S.inv && S.inv.programs) || [];
  const appx = (S.inv && S.inv.appx) || [];
  const procs = new Set(((S.state && S.state.procs) || []).map((p) => p.toLowerCase()));
  const active = allDevices().filter((d) => d.state === 1);
  return window.CATALOG.map((c) => {
    const prog = c.program ? progs.find((p) => c.program.test(p.n)) : null;
    const pkg = c.appx ? appx.find((a) => c.appx.test(a)) : null;
    const running = (c.procs || []).some((p) => procs.has(p.toLowerCase()));
    const sp = (c.sessionProcs || c.procs || []).map((x) => x.toLowerCase());
    const sess = sessions().filter((s) => s.proc && sp.includes(s.proc.toLowerCase()));
    const apoDevs = c.apo ? active.filter((d) => d.apos.some((a) => c.apo.test(`${a.name || ''} ${a.dll || ''}`))) : [];
    const version = (prog && prog.v) || (pkg ? pkg.split('_')[1] : null);
    return { c, installed: !!(prog || pkg), running, sess, apoDevs, version };
  }).filter((x) => x.installed || x.running || x.sess.length || x.apoDevs.length);
}

function eqProgram() {
  const progs = (S.inv && S.inv.programs) || [];
  return progs.find((p) => /^Equalizer APO/i.test(p.n));
}

// ====================================================================== small components

const METER_LABELS = ['L', 'R', 'C', 'LFE', 'BL', 'BR', 'SL', 'SR'];

function meterEl(key, ch, size = '') {
  return `<div class="meter ${size}" data-meter="${key}" data-ch="${ch}"><div class="cover"></div><div class="peak"></div></div>`;
}

function meterRows(d, size = '') {
  const n = Math.max(1, Math.min(d.channels || 2, 8));
  const rows = [];
  for (let i = 0; i < n; i++) rows.push(`<div class="meter-row"><span class="ch">${n === 1 ? 'M' : METER_LABELS[i]}</span>${meterEl('d' + d.key, i, size)}</div>`);
  return `<div class="meters">${rows.join('')}</div>`;
}

function scaleRow() {
  const ticks = [-60, -40, -30, -20, -12, -6, -3, 0];
  return `<div class="scale"><span></span><div class="ticks">${ticks
    .map((db) => `<span style="left:${((db + 60) / 60) * 100}%">${db}</span>`)
    .join('')}</div></div>`;
}

function muteIcon(kind, o) {
  if (kind === 'dev' && o.flow === 'capture') return o.mute ? 'MicOff' : 'Mic';
  return o.mute ? 'VolumeX' : 'Volume2';
}

function volRow(kind, o) {
  const k = (kind === 'dev' ? 'd' : 's') + o.key;
  const v = Math.round((o.volume == null ? 0 : o.volume) * 100);
  return `<div class="vol-row">
    <button class="btn icon-only ${o.mute ? 'danger-on' : ''}" data-action="mute" data-kind="${kind}" data-key="${o.key}" data-mute="${k}" title="Mute / unmute">${icon(muteIcon(kind, o), 16)}</button>
    <input type="range" min="0" max="100" step="1" value="${v}" data-range="${k}" data-kind="${kind}" data-key="${o.key}" style="--val:${v}%" class="${o.mute ? 'is-muted' : ''}">
    <span class="pct" data-pct="${k}">${v}%</span>
  </div>`;
}

function apoChips(d) {
  if (!d.apos.length) return '<span class="muted-text">No extra effects</span>';
  return apoChain(d)
    .map((a) => `<span class="chip ${a.cls} ${a.ignored ? 'strike' : ''}" title="${esc(a.name || '')}\n${esc(a.dll || '')}${a.ignored ? '\nNot applied' : ''}">${esc(a.vendor)} · ${a.slot}${a.composite ? '+' : ''}</span>`)
    .join('');
}

function sysFxLabel(d) {
  if (d.sysFxDisabled === 1) return '<span style="color:var(--warn)">Off</span>';
  if (d.sysFxDisabled === 0) return 'On';
  return d.apos.length ? 'On' : '-';
}

// ====================================================================== illustrations

// Arc of a circle centred at (cx, cy) with radius r, spanning +-25 degrees on the left or right side.
function waveArc(cx, cy, r, side, cls) {
  const dx = r * 0.9063, dy = r * 0.4226;
  const x = side === 'left' ? cx - dx : cx + dx;
  return `<path class="wave ${cls}" d="M ${x.toFixed(1)} ${(cy - dy).toFixed(1)} A ${r} ${r} 0 0 ${side === 'left' ? 0 : 1} ${x.toFixed(1)} ${(cy + dy).toFixed(1)}"/>`;
}

function waves(cx, cy, radii, grad) {
  return `<g stroke="url(#${grad})">${radii.map((r, i) => waveArc(cx, cy, r, 'left', 'w' + (i + 1)) + waveArc(cx, cy, r, 'right', 'w' + (i + 1))).join('')}</g>`;
}

function speakerSvg() {
  const screws = [[98, 30], [222, 30], [98, 266], [222, 266]]
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="#0d1118" stroke="rgba(255,255,255,0.1)"/>`).join('');
  const frameScrews = [[-1, -1], [1, -1], [-1, 1], [1, 1]]
    .map(([sx, sy]) => `<circle cx="${160 + sx * 47}" cy="${190 + sy * 47}" r="2.6" fill="#0b0e14" stroke="rgba(255,255,255,0.12)"/>`).join('');
  return `<svg class="art speaker" viewBox="0 0 320 300" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="spkCab" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3344"/><stop offset="1" stop-color="#131823"/></linearGradient>
      <linearGradient id="spkEdge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity="0.22"/><stop offset="1" stop-color="#ffffff" stop-opacity="0.02"/></linearGradient>
      <radialGradient id="spkCone" cx="0.5" cy="0.42" r="0.62"><stop offset="0" stop-color="#424c62"/><stop offset="0.65" stop-color="#1c222e"/><stop offset="1" stop-color="#0d1118"/></radialGradient>
      <radialGradient id="spkCap" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#b4bfd3"/><stop offset="0.35" stop-color="#525d73"/><stop offset="1" stop-color="#181d28"/></radialGradient>
      <radialGradient id="spkDome" cx="0.36" cy="0.3" r="0.85"><stop offset="0" stop-color="#f1f5f9"/><stop offset="0.4" stop-color="#8590a6"/><stop offset="1" stop-color="#222835"/></radialGradient>
      <linearGradient id="spkRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6b7489"/><stop offset="0.5" stop-color="#1e2430"/><stop offset="1" stop-color="#535c71"/></linearGradient>
      <radialGradient id="spkGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.7"/><stop offset="0.6" stop-color="#818cf8" stop-opacity="0.25"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>
      <linearGradient id="spkWave" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#a78bfa"/></linearGradient>
    </defs>
    <ellipse cx="160" cy="290" rx="96" ry="7" fill="#000" opacity="0.45"/>
    ${waves(160, 190, [112, 132, 152], 'spkWave')}
    <rect x="82" y="14" width="156" height="268" rx="24" fill="url(#spkCab)" stroke="url(#spkEdge)" stroke-width="1.5"/>
    <rect x="91" y="23" width="138" height="250" rx="17" fill="none" stroke="#ffffff" stroke-opacity="0.04"/>
    ${screws}
    <circle cx="160" cy="72" r="31" fill="url(#spkRing)"/>
    <circle cx="160" cy="72" r="25" fill="#0e121a"/>
    <circle cx="160" cy="72" r="18" fill="url(#spkDome)"/>
    <ellipse cx="153" cy="65" rx="5" ry="3" fill="#fff" opacity="0.4"/>
    <circle class="led" cx="160" cy="118" r="3"/>
    <circle class="glow" cx="160" cy="190" r="92" fill="url(#spkGlow)"/>
    <circle cx="160" cy="190" r="72" fill="url(#spkRing)"/>
    <circle cx="160" cy="190" r="63" fill="#0a0d13"/>
    ${frameScrews}
    <g class="cone">
      <circle cx="160" cy="190" r="58" fill="url(#spkCone)" stroke="#1b202a" stroke-width="7"/>
      <circle cx="160" cy="190" r="45" fill="none" stroke="#ffffff" stroke-opacity="0.05"/>
      <circle cx="160" cy="190" r="34" fill="none" stroke="#ffffff" stroke-opacity="0.04"/>
      <circle cx="160" cy="190" r="21" fill="url(#spkCap)"/>
      <ellipse cx="153" cy="182" rx="7" ry="4" fill="#fff" opacity="0.28"/>
    </g>
    <rect x="134" y="263" width="52" height="8" rx="4" fill="#0a0d13" stroke="#ffffff" stroke-opacity="0.05"/>
  </svg>`;
}

function micSvg() {
  return `<svg class="art mic" viewBox="0 0 320 300" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="micMetal" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#252b37"/><stop offset="0.28" stop-color="#9aa5ba"/><stop offset="0.55" stop-color="#2f3646"/><stop offset="0.82" stop-color="#66718a"/><stop offset="1" stop-color="#1e232e"/>
      </linearGradient>
      <pattern id="micMesh" width="7" height="7" patternUnits="userSpaceOnUse">
        <rect width="7" height="7" fill="#131822"/><circle cx="3.5" cy="3.5" r="1.7" fill="#6b768d"/>
      </pattern>
      <linearGradient id="micShade" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#000" stop-opacity="0.65"/><stop offset="0.32" stop-color="#000" stop-opacity="0"/><stop offset="0.45" stop-color="#fff" stop-opacity="0.14"/><stop offset="0.62" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.65"/>
      </linearGradient>
      <radialGradient id="micInner" cx="0.5" cy="0.55" r="0.55"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.9"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>
      <radialGradient id="micGlow" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.6"/><stop offset="0.6" stop-color="#818cf8" stop-opacity="0.2"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0"/></radialGradient>
      <linearGradient id="micWave" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#a78bfa"/><stop offset="1" stop-color="#38bdf8"/></linearGradient>
      <clipPath id="micClip"><rect x="118" y="18" width="84" height="152" rx="42"/></clipPath>
    </defs>
    <ellipse cx="160" cy="290" rx="78" ry="7" fill="#000" opacity="0.45"/>
    ${waves(160, 92, [84, 104, 124], 'micWave')}
    <ellipse cx="160" cy="282" rx="58" ry="10" fill="url(#micMetal)"/>
    <ellipse cx="160" cy="279" rx="52" ry="7" fill="#1a1f29"/>
    <rect x="155" y="206" width="10" height="74" fill="url(#micMetal)"/>
    <rect x="151" y="166" width="18" height="44" rx="4" fill="url(#micMetal)"/>
    <circle class="glow" cx="160" cy="92" r="96" fill="url(#micGlow)"/>
    <g clip-path="url(#micClip)">
      <rect x="118" y="18" width="84" height="100" fill="url(#micMesh)"/>
      <rect class="inner" x="118" y="18" width="84" height="100" fill="url(#micInner)"/>
      <rect x="118" y="18" width="84" height="100" fill="url(#micShade)"/>
      <rect x="118" y="112" width="84" height="12" fill="url(#micMetal)"/>
      <rect x="118" y="124" width="84" height="46" fill="url(#micMetal)"/>
      <rect x="118" y="124" width="84" height="46" fill="#000" opacity="0.25"/>
    </g>
    <rect x="118" y="18" width="84" height="152" rx="42" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1.5"/>
    <circle class="led" cx="160" cy="142" r="3.5"/>
    <rect x="148" y="152" width="24" height="2" rx="1" fill="#fff" opacity="0.18"/>
    <path d="M 104 116 L 104 148 Q 104 206 160 206 Q 216 206 216 148 L 216 116" fill="none" stroke="url(#micMetal)" stroke-width="9" stroke-linecap="round"/>
    <circle cx="104" cy="116" r="10" fill="url(#micMetal)" stroke="#000" stroke-opacity="0.35"/>
    <circle cx="216" cy="116" r="10" fill="url(#micMetal)" stroke="#000" stroke-opacity="0.35"/>
    <circle cx="104" cy="116" r="3.5" fill="#11151d"/>
    <circle cx="216" cy="116" r="3.5" fill="#11151d"/>
  </svg>`;
}

// ====================================================================== views: overview

function deviceSwitcher(flow, current) {
  const list = devices(flow).sort((a, b) => devTitle(a).localeCompare(devTitle(b)));
  const label = flow === 'render' ? 'Switch output' : 'Switch input';
  if (list.length < 2 && current) {
    return `<div class="switcher"><div class="eyebrow">${icon('ArrowLeftRight', 12)} ${label}</div><span class="muted-text">This is the only active ${flow === 'render' ? 'output' : 'input'}. Connect or enable another device to switch.</span></div>`;
  }
  return `<div class="switcher">
    <div class="eyebrow">${icon('ArrowLeftRight', 12)} ${label}</div>
    <div class="dev-options">${list.map((d) => {
      const cur = current && d.id === current.id;
      return `<button class="dev-option ${cur ? 'current' : ''}" ${cur ? 'disabled' : `data-action="default" data-role="all" data-id="${esc(d.id)}"`} title="${cur ? 'Currently active' : 'Make this the active ' + (flow === 'render' ? 'output' : 'input')}">
        <span class="opt-icon">${icon(ffIcon(d), 18)}</span>
        <span class="opt-text"><b>${esc(devTitle(d))}</b><small>${esc(d.iface || '')} · ${esc(fmtLabel(d))}</small></span>
        ${cur ? `<span class="opt-state">${icon('CircleCheck', 18)} Active</span>` : `<span class="opt-state go">Use ${icon('ChevronRight', 16)}</span>`}
      </button>`;
    }).join('')}</div>
  </div>`;
}

function stageCard(d, flow) {
  const isOut = flow === 'render';
  const art = isOut ? speakerSvg() : micSvg();
  if (!d) {
    return `<div class="card stage-card">
      <div class="eyebrow">${isOut ? 'Active output' : 'Active input'}</div>
      <div class="stage-art off">${art}</div>
      <div class="stage-title"><h2>No ${isOut ? 'output' : 'input'} active</h2></div>
      ${deviceSwitcher(flow, null)}
    </div>`;
  }
  const v = Math.round((d.volume || 0) * 100);
  const chips = [`<span class="chip">${icon('AudioLines', 12)} ${esc(fmtLabel(d))}</span>`, `<span class="chip">${icon('Plug', 12)} ${esc(busLabel(d.bus))}</span>`];
  const vendors = [...new Map(apoChain(d).filter((a) => !a.ignored && a.cls !== 'win').map((a) => [a.vendor, a])).values()];
  vendors.forEach((a) => chips.push(`<span class="chip ${a.cls}">${icon('Sparkles', 12)} ${esc(a.vendor)}</span>`));
  if (!isOut && v < 25 && !d.mute) chips.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Low microphone level (${v}%)</span>`);
  if (d.mute) chips.push(`<span class="chip bad">${icon('VolumeX', 12)} Muted</span>`);
  if (!isOut && !d.monitoring) chips.push(`<button class="chip chip-btn" data-action="inputmon-on" title="Show the live microphone level. Windows will show the microphone as in use while this is on.">${icon('EyeOff', 12)} Input metering off · turn on</button>`);

  return `<div class="card stage-card is-default ${d.mute ? 'is-muted' : ''}" data-mutecard="d${d.key}">
    <div class="stage-top">
      <div class="eyebrow">${icon(isOut ? 'Speaker' : 'Mic', 12)} ${isOut ? 'Active output' : 'Active input'}</div>
      <div class="stage-vol"><span class="readout" data-db="d${d.key}">-∞ dB</span></div>
    </div>
    <div class="stage-art" data-glow="d${d.key}">${art}</div>
    <div class="stage-title">
      <h2>${esc(devTitle(d))}</h2>
      <div class="sub">${esc(d.iface || '')}</div>
    </div>
    <div class="chips center">${chips.join('')}</div>
    <div>
      ${meterRows(d, 'lg')}
      ${scaleRow()}
    </div>
    <div class="stage-volume">
      ${volRow('dev', d)}
      <div class="big-number"><div class="v"><span data-bigpct="d${d.key}">${v}</span><small>%</small></div><div class="db" data-voldb="d${d.key}">${d.volumeDb != null ? d.volumeDb.toFixed(1) + ' dB' : ''}</div></div>
    </div>
    ${deviceSwitcher(flow, d)}
  </div>`;
}

function chainView(d) {
  if (!d) return '<div class="empty">No active output</div>';
  const sess = sessionsOn(d.key).filter((s) => !s.system);
  const playing = sess.filter((s) => s.state === 1);
  const stack = sess.slice(0, 7).map((s) => {
    const png = s.path && S.icons[s.path];
    return `<span class="mini" title="${esc(sessName(s))}">${png ? `<img src="data:image/png;base64,${png}" alt="">` : esc(sessName(s).charAt(0))}</span>`;
  }).join('');

  const nodes = [];
  nodes.push(`<div class="node">
    <div class="k">${icon('AppWindow', 12)} Sources</div>
    <div class="t">${playing.length} ${plural(playing.length, 'app playing', 'apps playing')}</div>
    <div class="app-stack">${stack || '<span class="muted-text">No open sessions</span>'}</div>
    <div class="d">${esc(playing.map(sessName).slice(0, 3).join(', ')) || 'Currently silent'}</div>
  </div>`);
  nodes.push(`<div class="node">
    <div class="k">${icon('Combine', 12)} Windows audio engine</div>
    <div class="t">Shared mode</div>
    <div class="d">All apps are mixed in 32-bit float at ${d.rate ? d.rate / 1000 + ' kHz' : '-'}</div>
  </div>`);

  const chain = apoChain(d);
  const effective = chain.filter((a) => !a.ignored);
  const items = chain.map((a) => {
    const slot = SLOT_INFO[a.slot] ? SLOT_INFO[a.slot][0] : a.slot;
    const why = !a.ignored ? (a.cls === 'eq' && eqLoaded() === true ? 'verified' : '') : d.sysFxDisabled === 1 ? 'enhancements off' : 'not loaded';
    return `<div class="apo-item ${a.cls} ${a.ignored ? 'ignored' : ''}" title="${esc(slot)}${a.composite ? ', composite slot' : ''}\n${esc(a.name || '')}\n${esc(a.dll || '')}">
      <span class="slot">${a.slot}${a.composite ? '+' : ''}</span><span class="nm">${esc(a.vendor)}</span>${why ? `<span class="why">${why}</span>` : ''}</div>`;
  });
  nodes.push(`<div class="node wide ${effective.some((a) => a.cls === 'eq') ? 'eq' : ''}">
    <div class="k">${icon('Sparkles', 12)} Effects (APO)</div>
    <div class="t">${chain.length ? `${effective.length} of ${chain.length} applied` : 'No effects'}</div>
    ${chain.length ? `<div class="apo-list">${items.join('')}</div>` : '<div class="d">Audio goes straight to the driver</div>'}
  </div>`);
  nodes.push(`<div class="node out">
    <div class="k">${icon(ffIcon(d), 12)} Hardware</div>
    <div class="t">${esc(devTitle(d))}</div>
    <div class="d">${esc(d.iface || '')}<br>${esc(fmtLabel(d))}</div>
  </div>`);

  const link = `<div class="link">${icon('ChevronRight', 16)}</div>`;
  return `<div class="chain">${nodes.join(link)}</div>`;
}

// Picks the frequencies where the EQ curve is highest and lowest, so the tone test has the
// largest expected level difference.
function eqTestPlan() {
  if (!S.eq || !S.eq.filters.length) return null;
  const r = window.eqResponse(S.eq, 400).filter((p) => p.f >= 60 && p.f <= 12000);
  const hi = r.reduce((a, b) => (b.db > a.db ? b : a));
  const lo = r.reduce((a, b) => (b.db < a.db ? b : a));
  return { f1: Math.round(hi.f), e1: hi.db, f2: Math.round(lo.f), e2: lo.db, expected: hi.db - lo.db };
}

function runEqTest(devKey) {
  const plan = eqTestPlan();
  if (!plan || plan.expected < 6) {
    S.eqTest = { devKey, verdict: 'flat' };
  } else {
    S.eqTest = { devKey, running: true, ...plan };
    window.audio.cmd(`eqtest ${devKey} ${plan.f1} ${plan.f2}`);
  }
  render();
}

function onEqTestResult(m) {
  const t = S.eqTest && S.eqTest.devKey === m.key ? S.eqTest : { devKey: m.key };
  t.running = false;
  if (m.error) {
    t.verdict = 'error';
    t.error = m.error;
  } else {
    Object.assign(t, m);
    t.measured = m.l1 - m.l2;
    const snr = Math.min(m.l1 - m.b1, m.l2 - m.b2);
    if (snr < 10) t.verdict = 'noisy';
    else if (Math.abs(t.measured - t.expected) <= 2) t.verdict = 'active';
    else if (Math.abs(t.measured) <= 2) t.verdict = 'inactive';
    else t.verdict = 'unclear';
  }
  S.eqTest = t;
  render();
}

function testButton(d, label = 'Test with a tone') {
  return `<button class="btn sm" data-action="eqtest" data-key="${d.key}" title="Plays a quiet 1.5 second test tone on this output and records it back to measure the EQ. No admin rights needed.">${icon('AudioWaveform', 13)} ${label}</button>`;
}

function eqTestNotice(d) {
  const t = S.eqTest;
  if (!t || t.devKey !== d.key) return null;
  const db = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';
  const numbers = t.measured != null
    ? `Test tones at ${fmtHz(t.f1)} and ${fmtHz(t.f2)}: measured difference <b>${db(t.measured)}</b>, your EQ curve predicts <b>${db(t.expected)}</b>.`
    : '';
  switch (t.verdict) {
    case undefined:
      return `<div class="notice info">${icon('AudioWaveform', 16)}<div><b>Testing...</b> Playing a quiet test tone on ${esc(devTitle(d))} and recording it back.</div></div>`;
    case 'active':
      return `<div class="notice ok">${icon('ShieldCheck', 16)}<div><b>Verified: Equalizer APO is processing this output.</b> ${numbers}</div></div>`;
    case 'inactive':
      return `<div class="notice bad">${icon('TriangleAlert', 16)}<div><b>Equalizer APO is not processing this output.</b> ${numbers} Both tones came out at the same level, so the EQ has no effect. In the Device Selector, enable "Troubleshooting options", try a different install mode, then restart the computer.
        <div><button class="btn sm" data-action="open" data-target="eq-configurator">${icon('ExternalLink', 13)} Open Device Selector</button> ${testButton(d, 'Test again')}</div></div></div>`;
    case 'noisy':
      return `<div class="notice">${icon('TriangleAlert', 16)}<div><b>Test unclear:</b> other audio was too loud at the test frequencies. Pause music or games for a moment and test again.<div>${testButton(d, 'Test again')}</div></div></div>`;
    case 'flat':
      return `<div class="notice">${icon('Info', 16)}<div>The EQ curve is almost flat, so a tone test cannot tell whether it is applied. Use the administrator check instead.</div></div>`;
    case 'error':
      return `<div class="notice bad">${icon('TriangleAlert', 16)}<div><b>Test failed:</b> ${esc(t.error)}<div>${testButton(d, 'Test again')}</div></div></div>`;
    default:
      return `<div class="notice">${icon('TriangleAlert', 16)}<div><b>Test unclear.</b> ${numbers} Other effects on this device (for example Realtek) may also change the level. Try again with no other audio playing.<div>${testButton(d, 'Test again')}</div></div></div>`;
  }
}

function eqNotice(d) {
  const st = eqStatus();
  if (!st) return '';
  const mine = st.perDev.find((p) => p.d.key === d.key);
  if (!mine) return '';
  if (eqVerifiedBy() === 'audiodg') {
    if (st.loaded) return `<div class="notice ok">${icon('ShieldCheck', 16)}<div><b>Confirmed:</b> EqualizerAPO.dll is loaded in the Windows audio engine (audiodg.exe), so your EQ is being applied.</div></div>`;
    return `<div class="notice bad">${icon('TriangleAlert', 16)}<div><b>Equalizer APO is not loaded</b> in the audio engine even though it is registered on this device, so the EQ currently has no effect on the sound. In the Device Selector, enable "Troubleshooting options", try a different install mode, then restart the computer.
      <div><button class="btn sm" data-action="open" data-target="eq-configurator">${icon('ExternalLink', 13)} Open Device Selector</button></div></div></div>`;
  }
  const tested = eqTestNotice(d);
  if (tested) return tested;
  return `<div class="notice info">${icon('Info', 16)}<div><b>Equalizer APO is registered on this output, but not verified yet.</b> The tone test plays a quiet 1.5 second tone and records the output back to check that the EQ curve is really applied. No administrator rights needed.
    <div>${testButton(d)} <button class="btn sm" data-action="admin">${icon('Shield', 13)} Check as administrator</button></div></div></div>`;
}

function viewOverview() {
  return `
    <div class="page-head">
      <div><h1>Overview</h1><p>Your active audio output and input. Pick another device below a card to switch.</p></div>
      <div class="actions">
        <button class="btn" data-action="open" data-target="sound-settings">${icon('Settings2', 15)} Windows sound</button>
        <button class="btn" data-action="open" data-target="volume-mixer">${icon('SlidersHorizontal', 15)} Volume mixer</button>
      </div>
    </div>
    <div class="grid stage">${stageCard(defaultDev('render'), 'render')}${stageCard(defaultDev('capture'), 'capture')}</div>`;
}

// ====================================================================== views: devices

function deviceCard(d) {
  const def = isDefault(d, 'console');
  const comm = isDefault(d, 'comm');
  const sess = sessionsOn(d.key).filter((s) => !s.system);
  const badges = [];
  if (def) badges.push(`<span class="chip accent">${icon('Star', 12)} Default</span>`);
  if (comm) badges.push(`<span class="chip accent">${icon('Phone', 12)} Communications</span>`);
  if (d.mute) badges.push(`<span class="chip bad">${icon('VolumeX', 12)} Muted</span>`);
  if (d.flow === 'capture' && d.volume < 0.25 && !d.mute) badges.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Low level</span>`);
  if (d.flow === 'capture' && !d.monitoring) badges.push(`<span class="chip">${icon('EyeOff', 12)} Metering off</span>`);

  const actions = [];
  if (!def) actions.push(`<button class="btn sm" data-action="default" data-role="console" data-id="${esc(d.id)}" title="Set as the default device">${icon('Star', 13)} Set default</button>`);
  if (!comm) actions.push(`<button class="btn sm icon-only" data-action="default" data-role="comm" data-id="${esc(d.id)}" title="Set as the communications device (calls, Discord...)">${icon('Phone', 13)}</button>`);

  return `<div class="card dev-card ${def ? 'is-default' : ''}">
    <div class="card-head">
      <div class="tile" data-glow="d${d.key}">${icon(ffIcon(d), 22)}</div>
      <div class="titles">
        <h3>${esc(devTitle(d))}</h3>
        <div class="sub">${esc(d.iface || '')}</div>
        ${badges.length ? `<div class="chips" style="margin-top:8px">${badges.join('')}</div>` : ''}
      </div>
      <div class="dev-actions">${actions.join('')}</div>
    </div>
    <div>
      <div class="level-line"><span>Signal level</span><span class="readout" data-db="d${d.key}">-∞ dB</span></div>
      ${meterRows(d)}
    </div>
    ${volRow('dev', d)}
    <div class="divider"></div>
    <div class="kv">
      <div><div class="k">Format</div><div class="v">${esc(fmtLabel(d))}</div></div>
      <div><div class="k">Connection</div><div class="v">${esc(busLabel(d.bus))}</div></div>
      <div><div class="k">Type</div><div class="v">${esc(ffLabel(d))}</div></div>
      <div><div class="k">Audio enhancements</div><div class="v">${sysFxLabel(d)}</div></div>
    </div>
    <div><div class="eyebrow">Effects (APO chain)</div><div class="chips">${apoChips(d)}</div></div>
    <div><div class="eyebrow">Apps on this ${d.flow === 'render' ? 'output' : 'input'}</div>
      <div class="mini-apps">${sess.length ? sess.map(miniApp).join('') : '<span class="muted-text">No app is using this device right now</span>'}</div>
    </div>
  </div>`;
}

function inactiveList(flow) {
  const list = devices(flow, false).filter((d) => d.state !== 1);
  if (!list.length) return '';
  const stateLabel = (st) => (st === 2 ? 'Disabled' : st === 8 ? 'Unplugged' : 'Unavailable');
  return `<details style="margin-top:24px">
    <summary class="section-title" style="margin:0 0 12px">${icon('ChevronRight', 14, 'chev')} Inactive devices (${list.length})</summary>
    <div class="inactive-list">${list
      .sort((a, b) => devTitle(a).localeCompare(devTitle(b)))
      .map((d) => `<div class="inactive-row">${icon(ffIcon(d), 16)}<span class="name">${esc(devTitle(d))}</span><span>${esc(d.iface || '')}</span><span class="chip" style="margin-left:auto">${stateLabel(d.state)}</span></div>`)
      .join('')}</div>
  </details>`;
}

function viewDevices(flow) {
  const list = devices(flow).sort((a, b) => isDefault(b) - isDefault(a) || devTitle(a).localeCompare(devTitle(b)));
  const isOut = flow === 'render';
  const monitor = S.state ? S.state.inputMonitor : false;
  return `
    <div class="page-head">
      <div><h1>${isOut ? 'Outputs' : 'Inputs'}</h1><p>${isOut ? 'All active playback devices, their format, effects and the apps using them' : 'Microphones and other inputs, their levels and the apps recording from them'}</p></div>
      <div class="actions">
        ${isOut ? '' : `<label class="switch" title="To get an input level from Windows, the app keeps a stream open on the microphone. That is why the microphone icon shows in the taskbar."><input type="checkbox" data-setting="inputMonitor" ${monitor ? 'checked' : ''}><span class="track"></span>Input level metering</label>`}
        <button class="btn" data-action="open" data-target="${isOut ? 'mmsys' : 'mmsys-rec'}">${icon('ExternalLink', 15)} Sound control panel</button>
      </div>
    </div>
    ${!isOut && monitor ? `<div class="notice info" style="margin:0 0 18px">${icon('Info', 16)}<div>While metering is on, Windows shows that Nenad Utility is using the microphone. No audio is recorded or saved; it is only used to display the level.</div></div>` : ''}
    ${list.length ? `<div class="grid two">${list.map(deviceCard).join('')}</div>` : `<div class="empty">No active ${isOut ? 'outputs' : 'inputs'}</div>`}
    ${inactiveList(flow)}`;
}

// ====================================================================== views: apps

function appRow(s) {
  const cat = window.findCatalogByProc(s.proc);
  const meta = [s.proc ? `${s.proc}.exe` : null, s.pid ? `PID ${s.pid}` : null, cat && cat.name !== sessName(s) ? cat.name : null].filter(Boolean).join(' · ');
  return `<div class="app-row ${s.state === 1 ? '' : 'inactive'}">
    ${sessTile(s)}
    <div style="min-width:0"><div class="name">${esc(sessName(s))}</div><div class="meta">${esc(meta || 'Windows')}</div></div>
    <div>${s.state === 1 ? '<span class="chip ok"><span class="pulse-dot"></span>Active</span>' : '<span class="chip">Silent</span>'}</div>
    <div>${meterEl('s' + s.key, 'max', 'sm')}</div>
    ${volRow('sess', s)}
  </div>`;
}

function viewApps() {
  const groups = [...devices('render'), ...devices('capture')]
    .map((d) => ({ d, list: sessionsOn(d.key).filter((s) => S.showInactiveApps || s.state === 1) }))
    .filter((g) => g.list.length);
  return `
    <div class="page-head">
      <div><h1>Apps</h1><p>Which app uses which output or input, and how loud it is</p></div>
      <div class="actions">
        <label class="switch"><input type="checkbox" data-toggle="inactive" ${S.showInactiveApps ? 'checked' : ''}><span class="track"></span>Show silent sessions</label>
        <button class="btn" data-action="open" data-target="volume-mixer">${icon('ExternalLink', 15)} Windows mixer</button>
      </div>
    </div>
    ${groups.length ? groups.map((g) => `<div class="app-group">
      <div class="app-group-head">${icon(ffIcon(g.d), 16)}<strong>${esc(devTitle(g.d))}</strong><span>${esc(g.d.iface || '')}</span>
        <span class="chip" style="margin-left:4px">${g.d.flow === 'render' ? 'Output' : 'Input'}</span>
        ${isDefault(g.d) ? `<span class="chip accent">${icon('Star', 12)} Default</span>` : ''}</div>
      <div class="app-list">${g.list.map(appRow).join('')}</div>
    </div>`).join('') : '<div class="empty">No app has an audio session right now</div>'}`;
}

// ====================================================================== views: software

function fmtHz(f) {
  if (f == null) return '-';
  return f >= 1000 ? `${+(f / 1000).toFixed(f % 1000 ? 2 : 0)} kHz` : `${+f.toFixed(1)} Hz`;
}

const FILTER_NAMES = { PK: 'Peak', LSC: 'Low shelf', HSC: 'High shelf', LS: 'Low shelf', HS: 'High shelf', LP: 'Low-pass', HP: 'High-pass', LPQ: 'Low-pass', HPQ: 'High-pass', BP: 'Band-pass', NO: 'Notch', AP: 'All-pass' };

function eqChart(eq) {
  const W = 1000, H = 300, L = 46, R = 14, T = 14, B = 30;
  const pw = W - L - R, ph = H - T - B;
  const resp = window.eqResponse(eq, 300);
  const pre = eq.preamps.reduce((a, p) => a + p.gain, 0);
  const maxAbs = Math.max(6, ...resp.map((p) => Math.abs(p.db)), ...resp.map((p) => Math.abs(p.db + pre)));
  const range = Math.ceil((maxAbs + 1) / 6) * 6;
  const x = (f) => L + ((Math.log10(f) - Math.log10(20)) / 3) * pw;
  const y = (db) => T + ((range - db) / (2 * range)) * ph;

  const parts = [];
  parts.push(`<defs>
    <linearGradient id="eqStroke" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#a78bfa"/></linearGradient>
    <linearGradient id="eqFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.28"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0.02"/></linearGradient>
  </defs>`);
  for (let dec = 10; dec <= 10000; dec *= 10) {
    for (let m = 1; m <= 9; m++) {
      const f = dec * m;
      if (f < 20 || f > 20000) continue;
      const major = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].includes(f);
      parts.push(`<line x1="${x(f)}" x2="${x(f)}" y1="${T}" y2="${T + ph}" stroke="rgba(255,255,255,${major ? 0.07 : 0.03})"/>`);
      if (major) parts.push(`<text x="${x(f)}" y="${H - 8}" fill="#5f6779" font-size="12" text-anchor="middle">${f >= 1000 ? f / 1000 + 'k' : f}</text>`);
    }
  }
  parts.push(`<line x1="${x(20000)}" x2="${x(20000)}" y1="${T}" y2="${T + ph}" stroke="rgba(255,255,255,0.07)"/>`);
  const step = range <= 12 ? 3 : 6;
  for (let db = -range; db <= range; db += step) {
    parts.push(`<line x1="${L}" x2="${L + pw}" y1="${y(db)}" y2="${y(db)}" stroke="rgba(255,255,255,${db === 0 ? 0.18 : 0.05})"/>`);
    parts.push(`<text x="${L - 8}" y="${y(db) + 4}" fill="#5f6779" font-size="12" text-anchor="end">${db > 0 ? '+' + db : db}</text>`);
  }
  const pts = resp.map((p) => `${x(p.f).toFixed(1)},${y(p.db).toFixed(1)}`);
  parts.push(`<path d="M${x(20)},${y(0)} L${pts.join(' L')} L${x(20000)},${y(0)} Z" fill="url(#eqFill)"/>`);
  if (pre) {
    const pp = resp.map((p) => `${x(p.f).toFixed(1)},${y(p.db + pre).toFixed(1)}`);
    parts.push(`<path d="M${pp.join(' L')}" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="5 5" opacity="0.7"/>`);
  }
  parts.push(`<path d="M${pts.join(' L')}" fill="none" stroke="url(#eqStroke)" stroke-width="3" stroke-linejoin="round"/>`);
  eq.filters.forEach((f, i) => {
    if (!f.on || !f.fc || f.fc < 20 || f.fc > 20000) return;
    const cx = x(f.fc), cy = y(window.eqValueAt(eq, f.fc));
    parts.push(`<g><title>${esc(f.label)}: ${FILTER_NAMES[f.type.split(' ')[0]] || f.type} ${fmtHz(f.fc)}${f.gain != null ? ', ' + f.gain + ' dB' : ''}${f.q != null ? ', Q ' + f.q : ''}</title>
      <circle cx="${cx}" cy="${cy}" r="11" fill="#0d1016" stroke="${(f.gain || 0) >= 0 ? '#34d399' : '#fb7185'}" stroke-width="2"/>
      <text x="${cx}" y="${cy + 4}" fill="#e7eaf0" font-size="11" font-weight="700" text-anchor="middle">${i + 1}</text></g>`);
  });
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, sans-serif">${parts.join('')}</svg>`;
}

function filterTable(eq) {
  const pre = eq.preamps.reduce((a, p) => a + p.gain, 0);
  const rows = eq.filters.map((f, i) => `<tr class="${f.on ? '' : 'off'}">
      <td>${i + 1}</td>
      <td><span class="type-tag" title="${esc(FILTER_NAMES[f.type.split(' ')[0]] || f.type)}">${esc(f.type)}</span></td>
      <td class="num">${fmtHz(f.fc)}</td>
      <td class="num ${f.gain > 0 ? 'gain-pos' : f.gain < 0 ? 'gain-neg' : ''}">${f.gain != null ? (f.gain > 0 ? '+' : '') + f.gain.toFixed(1) + ' dB' : '-'}</td>
      <td class="num">${f.q != null ? f.q : f.bw != null ? f.bw + ' oct' : '-'}</td>
    </tr>`).join('');
  return `<table class="ftable">
    <thead><tr><th>#</th><th>Type</th><th class="num">Frequency</th><th class="num">Gain</th><th class="num">Q</th></tr></thead>
    <tbody>
      <tr><td>${icon('Volume2', 13)}</td><td><span class="type-tag">PREAMP</span></td><td class="num">-</td><td class="num ${pre < 0 ? 'gain-neg' : pre > 0 ? 'gain-pos' : ''}">${(pre > 0 ? '+' : '') + pre.toFixed(1)} dB</td><td class="num">-</td></tr>
      ${rows}
    </tbody>
  </table>`;
}

function eqCard() {
  const st = eqStatus();
  if (!st) return '';
  const eq = S.eq;
  const prog = eqProgram();
  const main = eq && eq.files[0];
  const chips = [];
  st.perDev.forEach((p) => chips.push(`<span class="chip ${p.ignored ? 'warn' : 'eq'}">${icon(ffIcon(p.d), 12)} ${esc(devTitle(p.d))} · ${esc(p.d.iface || '')}${p.d.state !== 1 ? ' (inactive)' : ''}</span>`));
  if (!st.perDev.length) chips.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Not installed on any device</span>`);
  if (st.loaded === true && eqVerifiedBy() === 'audiodg') chips.push(`<span class="chip ok">${icon('ShieldCheck', 12)} Loaded in audio engine</span>`);
  else if (st.loaded === true) chips.push(`<span class="chip ok">${icon('AudioWaveform', 12)} Verified by tone test</span>`);
  else if (st.loaded === false) chips.push(`<span class="chip bad">${icon('TriangleAlert', 12)} Not applied</span>`);
  else chips.push(`<span class="chip">${icon('Shield', 12)} Not verified yet</span>`);
  if (eq) {
    const pre = eq.preamps.reduce((a, p) => a + p.gain, 0);
    const n = eq.filters.filter((f) => f.on).length;
    chips.push(`<span class="chip">Preamp ${pre.toFixed(1)} dB</span>`);
    chips.push(`<span class="chip">${n} active ${plural(n, 'filter', 'filters')}</span>`);
    if (eq.devices.length) chips.push(`<span class="chip warn">Device: ${esc(eq.devices.join(', '))}</span>`);
  }
  const defOut = defaultDev('render');
  const notice = defOut && st.perDev.some((p) => p.d.key === defOut.key)
    ? eqNotice(defOut)
    : `<div class="notice">${icon('Info', 16)}<div>Equalizer APO is not installed on the current default output${defOut ? ` (<b>${esc(devTitle(defOut))}</b>)` : ''}, so it does not affect the audio going there.</div></div>`;

  return `<div class="card eq-card">
    <div class="card-head">
      <div class="tile big" style="background:linear-gradient(135deg, rgba(244,114,182,0.22), rgba(167,139,250,0.16));color:#fbcfe8">${icon('AudioWaveform', 26)}</div>
      <div class="titles">
        <div class="eyebrow">System-wide equalizer (APO)</div>
        <h3 style="font-size:20px">Equalizer APO <span style="color:var(--dim);font-weight:400;font-size:14px">${prog && prog.v ? 'v' + esc(prog.v) : ''}</span></h3>
        <div class="sub">${esc(st.eq.configPath || '')}\\config.txt${main ? ' · modified ' + new Date(main.modified).toLocaleString('en-GB') : ''}</div>
        <div class="chips" style="margin-top:10px">${chips.join('')}</div>
      </div>
      <div class="dev-actions">
        <button class="btn primary" data-action="open" data-target="eq-editor">${icon('SlidersHorizontal', 15)} Editor</button>
        <button class="btn" data-action="open" data-target="eq-configurator" title="Choose the devices Equalizer APO is installed on">${icon('Settings2', 15)} Devices</button>
        <button class="btn icon-only" data-action="open" data-target="eq-folder" title="Open the configuration folder">${icon('FolderOpen', 15)}</button>
      </div>
    </div>
    ${notice}
    ${eq ? `<div class="eq-layout">
      <div class="chart-wrap">${eqChart(eq)}
        <div class="chart-legend">
          <span><i style="background:linear-gradient(90deg,#38bdf8,#a78bfa)"></i>Filter curve</span>
          <span><i style="background:repeating-linear-gradient(90deg,#94a3b8 0 4px,transparent 4px 7px)"></i>With preamp (actual level)</span>
          <span>Frequency response computed from config.txt (48 kHz)</span>
        </div>
      </div>
      <div>${filterTable(eq)}
        ${eq.other.length ? `<div class="eyebrow" style="margin-top:16px">Other commands</div><div class="chips">${eq.other.map((o) => `<span class="chip">${esc(o.line)}</span>`).join('')}</div>` : ''}
        ${eq.errors.length ? `<div class="notice bad">${icon('TriangleAlert', 16)}<div>${eq.errors.map(esc).join('<br>')}</div></div>` : ''}
      </div>
    </div>` : '<div class="empty" style="margin-top:16px">Loading configuration...</div>'}
  </div>`;
}

function softCard(x) {
  const { c } = x;
  const chips = [];
  if (x.installed) chips.push(`<span class="chip">${icon('Package', 12)} Installed${x.version ? ' v' + esc(x.version) : ''}</span>`);
  if (x.running) chips.push(`<span class="chip ok"><span class="pulse-dot"></span>Running</span>`);
  const where = [];
  const byDev = new Map();
  x.sess.forEach((s) => {
    const e = byDev.get(s.devKey) || { active: false, n: 0 };
    e.active = e.active || s.state === 1;
    e.n++;
    byDev.set(s.devKey, e);
  });
  for (const [k, e] of byDev) {
    const d = devByKey(k);
    if (!d) continue;
    where.push(`<div class="where-row">${icon(d.flow === 'render' ? 'Speaker' : 'Mic', 14)}<span>${d.flow === 'render' ? 'Output' : 'Input'}: <b>${esc(devTitle(d))}</b></span>${e.active ? '<span class="chip ok" style="margin-left:auto"><span class="pulse-dot"></span>active</span>' : '<span class="chip" style="margin-left:auto">silent</span>'}</div>`);
  }
  x.apoDevs.forEach((d) => {
    const used = apoChain(d).filter((a) => c.apo.test(`${a.name || ''} ${a.dll || ''}`));
    where.push(`<div class="where-row">${icon('Sparkles', 14)}<span>Effects on: <b>${esc(devTitle(d))}</b></span><span class="chip rtk" style="margin-left:auto">${used.map((a) => a.slot).join(' · ')}</span></div>`);
  });
  return `<div class="card soft-card">
    <div class="card-head">
      <div class="tile">${icon(c.icon || 'Package', 20)}</div>
      <div class="titles"><h3>${esc(c.name)}</h3><div class="sub">${esc(c.kind)}</div></div>
    </div>
    <div class="chips">${chips.join('')}</div>
    <p>${esc(c.desc)}</p>
    ${where.length ? `<div class="where">${where.join('')}</div>` : '<span class="muted-text">Not using any audio device right now</span>'}
    ${c.open ? `<div class="foot"><button class="btn sm" data-action="open" data-target="${c.open}">${icon('ExternalLink', 13)} Open</button></div>` : ''}
  </div>`;
}

function viewSoftware() {
  const soft = detectSoftware().sort((a, b) => (b.sess.length + b.apoDevs.length > 0) - (a.sess.length + a.apoDevs.length > 0) || b.running - a.running || a.c.name.localeCompare(b.c.name));
  const devRows = [...devices('render'), ...devices('capture')]
    .map((d) => `<div class="inactive-row" style="color:var(--text)">${icon(ffIcon(d), 16)}<span class="name" style="opacity:1;min-width:220px">${esc(devTitle(d))}</span><span style="color:var(--muted);min-width:200px">${esc(d.iface || '')}</span><div class="chips" style="margin-left:auto;justify-content:flex-end">${apoChips(d)}</div></div>`)
    .join('');
  return `
    <div class="page-head">
      <div><h1>Software &amp; effects</h1><p>Audio programs on this computer, where they are active and how they change the sound</p></div>
      <div class="actions">${S.state && !S.state.admin ? `<button class="btn" data-action="admin">${icon('Shield', 15)} Check as administrator</button>` : ''}</div>
    </div>
    <div class="section-title" style="margin-top:0">How audio reaches the active output</div>
    <div class="card">${chainView(defaultDev('render'))}</div>
    <div class="section-title">Equalizer</div>
    ${eqCard()}
    <div class="section-title">Effects (APO) per device</div>
    <div class="inactive-list">${devRows}</div>
    <div class="notice info" style="margin-top:10px">${icon('Info', 16)}<div>APOs (Audio Processing Objects) are effects Windows loads into the audio engine for each device. <b>SFX</b> is applied per stream, <b>MFX</b> per mode, <b>EFX</b> to the whole device after mixing. A <b>+</b> marks a composite (multi-APO) slot. Struck-through effects are not applied.</div></div>
    <div class="section-title">Audio software found</div>
    ${soft.length ? `<div class="grid soft">${soft.map(softCard).join('')}</div>` : '<div class="empty">Scanning installed programs...</div>'}`;
}

// ====================================================================== views: batteries

function periphType(name, type) {
  const s = `${type || ''} ${name || ''}`.toLowerCase();
  if (/mouse|mice|g50|g30|g70|mx master|mx anywhere/.test(s)) return 'mouse';
  if (/keyboard|keychron|k\d+ |kbd/.test(s)) return 'keyboard';
  if (/headset|headphone|buds|airpods|wh-|wf-|earbud/.test(s)) return 'headset';
  if (/controller|gamepad|dualsense|xbox/.test(s)) return 'controller';
  if (/phone|galaxy|iphone|pixel|hands-free/.test(s)) return 'phone';
  return 'device';
}

const PERIPH_ICON = { mouse: 'Mouse', keyboard: 'Keyboard', headset: 'Headphones', controller: 'Gamepad2', phone: 'Smartphone', device: 'Bluetooth' };

// Bluetooth profile nodes carry suffixes such as "Hands-Free HF" or "Avrcp Transport".
const cleanBtName = (n) => n.replace(/\s+(Hands-Free( HF| AG)?|Avrcp Transport|Stereo)$/i, '').trim();

// Time-left estimate learned from the discharge history (computed in main.js).
function estimateFor(key) {
  const e = S.estimates && S.estimates[key];
  if (e && e.hours != null) return { hours: e.hours, basisHours: e.basisHours };
  return { learning: true };
}

// All peripherals with a known (or knowingly unknown) battery level.
function peripherals() {
  const list = [];
  const g = S.ghub;
  if (g && g.devices) {
    for (const d of g.devices) {
      if (!d.hasBattery) continue;
      if (d.state && d.state !== 'ACTIVE') continue; // turned off or out of range
      list.push({ key: 'g:' + d.id, name: d.name, kind: periphType(d.name, d.type), pct: d.percentage, charging: d.charging, full: d.fullyCharged, critical: d.critical, hours: d.hoursLeft, source: d.connection === 'WIRED' ? 'USB' : '2.4 GHz' });
    }
  }
  const bt = S.bt;
  if (bt && bt.devices) {
    for (const d of bt.devices) {
      list.push({
        key: 'b:' + d.id, name: cleanBtName(d.name), kind: periphType(d.name), pct: d.battery,
        charging: !!d.charging, full: !!d.full, source: d.via === 'usb' ? 'USB' : 'Bluetooth',
        ...estimateFor('b:' + d.id),
      });
    }
  }
  if (bt && bt.keychronLink && !list.some((p) => /keychron/i.test(p.name))) {
    list.push({
      key: 'keychron-link', name: 'Keychron keyboard', kind: 'keyboard', pct: null, source: 'Keychron Link (2.4 GHz)',
      note: 'Keychron keyboards with stock firmware do not report their battery through the Link receiver, only over Bluetooth. Switch the keyboard to Bluetooth mode and the level will show up here automatically.',
    });
  }
  return list;
}

function batteryColor(p) {
  if (p == null) return '#5f6779';
  if (p <= 15) return '#f87171';
  if (p <= 35) return '#fbbf24';
  return '#34d399';
}

function batterySvg(p, charging) {
  const fillW = p == null ? 0 : Math.max(3, Math.round(108 * Math.min(100, p) / 100));
  const col = batteryColor(p);
  return `<svg class="battery-art" viewBox="0 0 140 64" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="batShell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b3344"/><stop offset="1" stop-color="#151a25"/></linearGradient>
      <linearGradient id="batGloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.28"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/></linearGradient>
    </defs>
    <rect x="2" y="4" width="124" height="56" rx="12" fill="url(#batShell)" stroke="#ffffff" stroke-opacity="0.14" stroke-width="2"/>
    <rect x="128" y="22" width="9" height="20" rx="4" fill="#3a4356"/>
    ${p == null ? '' : `<rect class="bat-fill" x="10" y="12" width="${fillW}" height="40" rx="7" fill="${col}"/>
    <rect x="10" y="12" width="${fillW}" height="40" rx="7" fill="url(#batGloss)"/>`}
    ${p == null ? '<text x="64" y="41" text-anchor="middle" font-size="22" font-weight="700" fill="#5f6779" font-family="Segoe UI, sans-serif">?</text>' : ''}
    ${charging ? '<path d="M70 14 L56 35 H66 L60 52 L76 29 H66 Z" fill="#fff" stroke="#0a0c11" stroke-width="2" stroke-linejoin="round"/>' : ''}
  </svg>`;
}

function fmtHours(h) {
  if (h == null) return null;
  if (h >= 48) return `about ${Math.round(h / 24)} days`;
  if (h >= 1) return `about ${Math.round(h)} h`;
  return `about ${Math.round(h * 60)} min`;
}

// ---------------------------------------------------------------------- device illustrations
// Shared gradients; every illustration uses viewBox 0 0 320 220 and a glow tinted by the battery colour.

const DEV_DEFS = `<defs>
  <linearGradient id="devShell" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2d3546"/><stop offset="1" stop-color="#141924"/></linearGradient>
  <linearGradient id="devShellSide" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a4357"/><stop offset="0.5" stop-color="#202634"/><stop offset="1" stop-color="#11151d"/></linearGradient>
  <linearGradient id="devEdge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.24"/><stop offset="1" stop-color="#fff" stop-opacity="0.03"/></linearGradient>
  <linearGradient id="devKey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a3141"/><stop offset="1" stop-color="#191e29"/></linearGradient>
  <linearGradient id="devScreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b2a44"/><stop offset="0.55" stop-color="#151b2b"/><stop offset="1" stop-color="#241a3d"/></linearGradient>
  <radialGradient id="devShine" cx="0.35" cy="0.25" r="0.7"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>`;

function mouseSvg() {
  return `<svg class="dev-art" viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg">${DEV_DEFS}
    <ellipse class="dev-glow" cx="160" cy="118" rx="86" ry="96"/>
    <ellipse cx="160" cy="212" rx="70" ry="6" fill="#000" opacity="0.45"/>
    <path d="M160 14 C 207 14 229 50 231 96 C 233 152 214 202 160 206 C 106 202 87 152 89 96 C 91 50 113 14 160 14 Z" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <path d="M160 14 C 207 14 229 50 231 96 C 233 152 214 202 160 206 C 106 202 87 152 89 96 C 91 50 113 14 160 14 Z" fill="url(#devShine)"/>
    <path d="M94 98 Q 160 116 226 98" fill="none" stroke="#0b0e14" stroke-width="2.5" opacity="0.8"/>
    <path d="M160 16 L 160 104" stroke="#0b0e14" stroke-width="2.5" opacity="0.8"/>
    <rect x="151" y="36" width="18" height="40" rx="9" fill="#0d1118" stroke="#ffffff" stroke-opacity="0.12"/>
    ${[44, 50, 56, 62, 68].map((y) => `<line x1="154" x2="166" y1="${y}" y2="${y}" stroke="#5b667c" stroke-width="1.6" stroke-linecap="round"/>`).join('')}
    <rect x="155" y="84" width="10" height="10" rx="3" fill="#1a1f2b" stroke="#ffffff" stroke-opacity="0.1"/>
    <rect x="86" y="104" width="7" height="22" rx="3.5" fill="#1a1f2b" stroke="#ffffff" stroke-opacity="0.1"/>
    <rect x="86" y="130" width="7" height="22" rx="3.5" fill="#1a1f2b" stroke="#ffffff" stroke-opacity="0.1"/>
    <circle class="dev-led" cx="160" cy="152" r="11" fill="none" stroke-width="3"/>
    <circle class="dev-led-fill" cx="160" cy="152" r="3.5"/>
  </svg>`;
}

function keyboardSvg() {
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
    const total = row.reduce((a, b) => a + b, 0);
    const u = (x1 - x0) / total;
    let x = x0;
    row.forEach((w, i) => {
      if (w === 0.25) { x += w * u; return; }
      const accent = (r === 0 && i === 0) || (r === 2 && i === row.length - 1) || (r === 1 && i === row.length - 1);
      keys.push(`<rect x="${(x + 1.2).toFixed(1)}" y="${(y0 + r * rowH).toFixed(1)}" width="${(w * u - 2.4).toFixed(1)}" height="${keyH}" rx="3" fill="${accent ? 'url(#devAccentKey)' : 'url(#devKey)'}" stroke="#ffffff" stroke-opacity="0.07"/>`);
      x += w * u;
    });
  });
  return `<svg class="dev-art" viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg">${DEV_DEFS}
    <defs><linearGradient id="devAccentKey" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e2574c"/><stop offset="1" stop-color="#a23a33"/></linearGradient></defs>
    <ellipse class="dev-glow" cx="160" cy="126" rx="150" ry="62"/>
    <ellipse cx="160" cy="190" rx="140" ry="6" fill="#000" opacity="0.45"/>
    <rect x="18" y="52" width="284" height="132" rx="14" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <rect x="18" y="52" width="284" height="132" rx="14" fill="url(#devShine)"/>
    <rect x="28" y="60" width="264" height="118" rx="8" fill="#0c1017"/>
    ${keys.join('')}
    <circle cx="284" cy="74" r="10" fill="url(#devShellSide)" stroke="#000" stroke-opacity="0.4"/>
    ${Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2; return `<line x1="${(284 + Math.cos(a) * 7).toFixed(1)}" y1="${(74 + Math.sin(a) * 7).toFixed(1)}" x2="${(284 + Math.cos(a) * 9.5).toFixed(1)}" y2="${(74 + Math.sin(a) * 9.5).toFixed(1)}" stroke="#0b0e14" stroke-width="1.2"/>`; }).join('')}
    <rect class="dev-led-fill" x="272" y="92" width="24" height="3" rx="1.5"/>
  </svg>`;
}

function phoneSvg() {
  return `<svg class="dev-art" viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg">${DEV_DEFS}
    <ellipse class="dev-glow" cx="160" cy="110" rx="70" ry="102"/>
    <ellipse cx="160" cy="214" rx="50" ry="5" fill="#000" opacity="0.45"/>
    <rect x="113" y="8" width="94" height="202" rx="20" fill="url(#devShellSide)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <rect x="118" y="13" width="84" height="192" rx="16" fill="url(#devScreen)"/>
    <rect x="118" y="13" width="84" height="192" rx="16" fill="url(#devShine)"/>
    <circle cx="160" cy="24" r="3.2" fill="#05070b"/>
    <rect class="dev-led-fill" x="141" y="86" width="38" height="18" rx="4" opacity="0.9"/>
    <rect x="179" y="91" width="3" height="8" rx="1.2" fill="#5f6779"/>
    ${[130, 140, 150].map((y, i) => `<rect x="${134 + i * 0}" y="${y}" width="${52 - i * 14}" height="4" rx="2" fill="#fff" opacity="0.10"/>`).join('')}
    <rect x="145" y="194" width="30" height="3" rx="1.5" fill="#fff" opacity="0.35"/>
    <rect x="109" y="56" width="4" height="22" rx="2" fill="#2b3242"/>
    <rect x="207" y="48" width="4" height="34" rx="2" fill="#2b3242"/>
  </svg>`;
}

function headsetSvg() {
  return `<svg class="dev-art" viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg">${DEV_DEFS}
    <ellipse class="dev-glow" cx="160" cy="120" rx="110" ry="90"/>
    <ellipse cx="160" cy="212" rx="90" ry="6" fill="#000" opacity="0.45"/>
    <path d="M84 132 C 84 46 236 46 236 132" fill="none" stroke="url(#devShellSide)" stroke-width="16" stroke-linecap="round"/>
    <path d="M92 118 C 96 62 224 62 228 118" fill="none" stroke="#0c1017" stroke-width="5" stroke-linecap="round" opacity="0.8"/>
    <rect x="62" y="112" width="52" height="84" rx="24" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <rect x="206" y="112" width="52" height="84" rx="24" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <circle class="dev-led" cx="88" cy="154" r="9" fill="none" stroke-width="2.6"/>
    <circle class="dev-led" cx="232" cy="154" r="9" fill="none" stroke-width="2.6"/>
  </svg>`;
}

function genericDeviceSvg() {
  return `<svg class="dev-art" viewBox="0 0 320 220" xmlns="http://www.w3.org/2000/svg">${DEV_DEFS}
    <ellipse class="dev-glow" cx="160" cy="110" rx="80" ry="80"/>
    <circle cx="160" cy="110" r="64" fill="url(#devShell)" stroke="url(#devEdge)" stroke-width="1.6"/>
    <path class="dev-led" d="M146 84 L 176 110 L 160 124 L 160 80 L 176 94 L 146 120" fill="none" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>`;
}

function deviceArt(kind) {
  switch (kind) {
    case 'mouse': return mouseSvg();
    case 'keyboard': return keyboardSvg();
    case 'phone': return phoneSvg();
    case 'headset': return headsetSvg();
    default: return genericDeviceSvg();
  }
}

const KIND_LABEL = { mouse: 'Mouse', keyboard: 'Keyboard', phone: 'Phone', headset: 'Headset', controller: 'Controller', device: 'Device' };

// Official product photos for known devices (transparent PNGs in renderer/assets/devices).
// Devices without a photo fall back to the drawn illustration.
const DEVICE_PHOTOS = [
  { match: /G502 X PLUS/i, src: 'assets/devices/logitech-g502-x-plus.png' },
  { match: /Keychron V1 Max/i, src: 'assets/devices/keychron-v1-max.png' },
  { match: /Galaxy S25 Ultra/i, src: 'assets/devices/samsung-galaxy-s25-ultra.png' },
  { match: /DualSense/i, src: 'assets/devices/sony-dualsense.png' },
];

function deviceVisual(p) {
  const photo = DEVICE_PHOTOS.find((d) => d.match.test(p.name));
  if (!photo) return deviceArt(p.kind);
  return `<div class="dev-photo-glow"></div><img class="dev-photo ${p.kind}" src="${photo.src}" alt="${esc(p.name)}" draggable="false">`;
}

function batteryCard(p) {
  const status = [];
  if (p.pct != null) {
    if (p.charging) status.push(`<span class="chip ok">${icon('Zap', 12)} ${p.full ? 'Fully charged' : 'Charging'}</span>`);
    else if (p.critical || p.pct <= 15) status.push(`<span class="chip bad">${icon('BatteryLow', 12)} Low, charge soon</span>`);
    if (p.hours != null && !p.charging) {
      const title = p.basisHours != null ? `Estimated from ${fmtHours(p.basisHours).replace('about ', '')} of your usage since the last charge` : 'Reported by the device';
      status.push(`<span class="chip" title="${esc(title)}">${icon('Clock', 12)} ${fmtHours(p.hours)} left</span>`);
    } else if (p.learning && !p.charging) {
      status.push(`<span class="chip" title="The app measures how fast the battery drops. It needs about 30 minutes of use and a 2 % drop since the last charge, then shows the time left.">${icon('Hourglass', 12)} Estimating time left...</span>`);
    }
    if (p.hours != null && p.charging) status.push(`<span class="chip">${icon('Clock', 12)} ${fmtHours(p.hours)} of use at this level</span>`);
  } else {
    status.push(`<span class="chip warn">${icon('CircleHelp', 12)} Level not available</span>`);
  }
  const col = batteryColor(p.pct);
  return `<div class="card stage-card bat-card ${p.pct == null ? 'unknown' : ''} ${p.charging ? 'charging' : ''}" style="--bat:${col}">
    <div class="stage-top">
      <div class="eyebrow">${icon(PERIPH_ICON[p.kind] || 'Bluetooth', 12)} ${KIND_LABEL[p.kind] || 'Device'}</div>
      <span class="chip">${esc(p.source)}</span>
    </div>
    <div class="stage-art bat-art">${deviceVisual(p)}</div>
    <div class="stage-title"><h2>${esc(p.name)}</h2></div>
    <div class="bat-main">
      ${batterySvg(p.pct, p.charging)}
      <div class="bat-pct" style="color:${col}">${p.pct != null ? `${p.pct}<small>%</small>` : '-'}</div>
    </div>
    <div class="chips center">${status.join('')}</div>
    ${p.note ? `<p class="bat-note">${esc(p.note)}</p>` : ''}
  </div>`;
}

function viewBatteries() {
  const list = peripherals();
  const g = S.ghub;
  const notes = [];
  if (!g || !g.connected) notes.push(`<div class="notice">${icon('Info', 16)}<div>Logitech G HUB is not running, so Logitech wireless devices cannot be read. Start G HUB to see their battery here.</div></div>`);
  return `
    <div class="page-head">
      <div><h1>Batteries</h1><p>Battery level of your wireless mouse, keyboard and other devices</p></div>
      <div class="actions"><button class="btn" data-action="open" data-target="bluetooth">${icon('Bluetooth', 15)} Bluetooth settings</button></div>
    </div>
    ${notes.join('')}
    ${list.length ? `<div class="grid bats">${list.map(batteryCard).join('')}</div>` : '<div class="empty">No wireless devices with a battery found</div>'}`;
}

function sideBatteries() {
  const list = peripherals().filter((p) => p.pct != null);
  if (!list.length) return '';
  return list.map((p) => `<button class="side-bat" data-action="nav" data-view="batteries" title="${esc(p.name)} · ${esc(p.source)}">
      ${icon(PERIPH_ICON[p.kind] || 'Bluetooth', 14)}<span class="nm">${esc(p.name.replace(/ (Wireless|Gaming|Mouse|Keyboard).*$/i, ''))}</span>
      ${p.charging ? icon('Zap', 12) : ''}<span class="pc" style="color:${batteryColor(p.pct)}">${p.pct}%</span>
      <span class="mini-bat"><i style="width:${Math.min(100, p.pct)}%;background:${batteryColor(p.pct)}"></i></span>
    </button>`).join('');
}

// ====================================================================== views: settings

function settingRow(key, iconName, title, desc, checked, disabled = false, note = '') {
  return `<div class="setting-row ${disabled ? 'disabled' : ''}">
    <div class="tile">${icon(iconName, 20)}</div>
    <div class="setting-text"><b>${title}</b><p>${desc}</p>${note ? `<p class="setting-note">${note}</p>` : ''}</div>
    <label class="switch"><input type="checkbox" data-setting="${key}" ${checked ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span class="track"></span></label>
  </div>`;
}

function viewSettings() {
  const s = S.settings || {};
  const monitor = S.state ? S.state.inputMonitor : !!s.inputMonitor;
  return `
    <div class="page-head">
      <div><h1>Settings</h1><p>How Nenad Utility starts and runs</p></div>
    </div>
    <div class="section-title" style="margin-top:0">Startup</div>
    <div class="card settings-card">
      ${settingRow('openAtLogin', 'Power', 'Start with Windows', 'Open Nenad Utility automatically when you sign in to Windows.', s.openAtLogin, false,
        s.dev ? 'Development build: this registers the dev version (electron.exe). Use the installed app for everyday use.' : '')}
      ${settingRow('startHidden', 'EyeOff', 'Start hidden in the tray', 'When started with Windows, stay in the tray instead of opening the window. Needs "Keep running in the tray".', s.startHidden, !s.tray)}
    </div>
    <div class="section-title">Window</div>
    <div class="card settings-card">
      ${settingRow('tray', 'PanelBottom', 'Keep running in the tray', 'Closing the window hides it to the tray next to the clock. Click the tray icon to open it again, right-click it to quit. Hover it to see battery levels.', s.tray)}
    </div>
    <div class="section-title">Audio</div>
    <div class="card settings-card">
      ${settingRow('inputMonitor', 'Mic', 'Input level metering', 'Show the live microphone level. While this is on, Windows shows the microphone as in use. Nothing is recorded.', monitor)}
    </div>
    <div class="section-title">About</div>
    <div class="card settings-card">
      <div class="setting-row">
        <div class="tile">${icon('Info', 20)}</div>
        <div class="setting-text"><b>Nenad Utility ${s.version ? 'v' + esc(s.version) : ''}</b><p>Audio devices, effects and battery levels for Windows.</p></div>
      </div>
    </div>`;
}

// ====================================================================== rendering

// Order matches the sidebar, so Ctrl+1..6 follow it.
const VIEWS = {
  overview: viewOverview,
  batteries: viewBatteries,
  outputs: () => viewDevices('render'),
  inputs: () => viewDevices('capture'),
  apps: viewApps,
  software: viewSoftware,
  settings: viewSettings,
};

function signature() {
  const st = S.state;
  if (!st) return 'none';
  const devs = st.devices.map((d) => [d.key, d.state, d.name, d.apos.length, d.sysFxDisabled, d.monitoring, d.rate, d.bits, d.mute, d.flow === 'capture' && d.volume < 0.25].join(':')).join('|');
  const sess = st.sessions.map((s) => [s.key, s.devKey, s.state, s.pid, S.icons[s.path] ? 1 : 0].join(':')).join('|');
  const extra = S.view === 'software' ? ((st.procs || []).length + ':' + (S.inv ? S.inv.programs.length + ':' + S.inv.appx.length : 0)) : '';
  return [S.view, devs, sess, JSON.stringify(st.defaults), st.admin, st.inputMonitor, JSON.stringify(st.audiodg), S.eq ? S.eq.files.map((f) => f.modified).join() + S.eq.filters.length : '', S.showInactiveApps, extra, S.view === 'settings' ? JSON.stringify(S.settings) : '', S.view === 'batteries' ? JSON.stringify(peripherals()) : '', S.eqTest ? (S.eqTest.verdict || 'running') + S.eqTest.devKey : ''].join('#');
}

function isDragging() {
  return $$('[data-range]').some((el) => +el.dataset.drag > Date.now());
}

function render(force = false) {
  renderChrome();
  if (!S.state) {
    $('#view').innerHTML = `<div class="empty" style="margin-top:80px">${icon('RefreshCw', 26)}<p>Connecting to the Windows audio system...</p></div>`;
    return;
  }
  const sig = signature();
  if (force || (sig !== S.sig && !isDragging())) {
    const main = $('#view');
    const scroll = main.scrollTop;
    const openDetails = $$('details', main).map((d) => d.open);
    main.innerHTML = `<div class="${force ? 'fade-in' : ''}">${VIEWS[S.view]()}</div>`;
    // Batteries with up to four devices fills the window as a 2 x 2 grid instead of scrolling.
    main.classList.toggle('fit', S.view === 'batteries' && peripherals().length <= 4);
    $$('details', main).forEach((d, i) => { if (openDetails[i]) d.open = true; });
    main.scrollTop = force ? 0 : scroll;
    S.sig = sig;
    collectMeters();
  }
  patch();
}

// Hover list for the "Live" pill: every connected device with its icon, name and battery.
function livePopover(audio, periphs) {
  const shortName = (n) => n.replace(/ (Wireless|Gaming).*$/i, '');
  const batRows = periphs.map((p) => `<div class="pop-row">
      <span class="pop-icon">${icon(PERIPH_ICON[p.kind] || 'Bluetooth', 14)}</span>
      <span class="pop-name">${esc(shortName(p.name))}</span>
      ${p.pct != null
        ? `${p.charging ? `<span class="pop-charge">${icon('Zap', 11)}</span>` : ''}<span class="pop-pct" style="color:${batteryColor(p.pct)}">${p.pct}%</span>`
        : '<span class="pop-tag">n/a</span>'}
    </div>`).join('');
  const audioRows = audio
    .sort((a, b) => (a.flow === b.flow ? isDefault(b) - isDefault(a) : a.flow === 'render' ? -1 : 1))
    .map((d) => `<div class="pop-row">
      <span class="pop-icon">${icon(ffIcon(d), 14)}</span>
      <span class="pop-name">${esc(devTitle(d))}</span>
      <span class="pop-tag ${isDefault(d) ? 'on' : ''}">${d.flow === 'render' ? 'Output' : 'Input'}${isDefault(d) ? ' · active' : ''}</span>
    </div>`).join('');
  return `<div class="pop-title">Connected devices</div>
    ${batRows ? `<div class="pop-section">${icon('BatteryMedium', 12)} Batteries</div>${batRows}` : ''}
    ${audioRows ? `<div class="pop-section">${icon('AudioLines', 12)} Audio</div>${audioRows}` : ''}`;
}

function renderChrome() {
  const live = $('#live');
  const audio = allDevices().filter((d) => d.state === 1);
  const periphs = peripherals();
  const n = audio.length + periphs.length;
  live.classList.toggle('on', S.helper && !!S.state);
  $('#live-text').textContent = S.helper && S.state ? `Live · ${n} connected ${plural(n, 'device', 'devices')}` : 'Connecting...';
  $('#live-pop').innerHTML = S.state ? livePopover(audio, periphs) : '';

  $('#count-outputs').textContent = S.state ? devices('render').length : '';
  $('#count-inputs').textContent = S.state ? devices('capture').length : '';
  const playing = sessions().filter((s) => s.state === 1 && !s.system).length;
  $('#count-apps').textContent = S.state ? playing : '';
  const bats = peripherals();
  $('#count-batteries').textContent = bats.length ? bats.length : '';
  $('#side-batteries').innerHTML = sideBatteries();
  $('#side-batteries').style.display = bats.some((b) => b.pct != null) ? '' : 'none';
  $('#count-software').textContent = S.inv ? detectSoftware().filter((x) => x.installed).length + (S.state && S.state.eqapo ? 1 : 0) : '';

  const showAdmin = !!S.state && !S.state.admin;
  const status = $('#side-status');
  status.innerHTML = showAdmin ? `<button class="btn sm" data-action="admin" style="justify-content:center">${icon('Shield', 13)} Run as administrator</button>` : '';
  status.style.display = showAdmin ? '' : 'none';
}

// Updates values that change often without rebuilding the DOM.
function patch() {
  for (const el of $$('[data-range]')) {
    const o = el.dataset.kind === 'dev' ? devByKey(+el.dataset.key) : sessByKey(+el.dataset.key);
    if (!o) continue;
    const v = Math.round((o.volume || 0) * 100);
    if (!(+el.dataset.drag > Date.now()) && +el.value !== v) {
      el.value = v;
      el.style.setProperty('--val', v + '%');
    }
    el.classList.toggle('is-muted', !!o.mute);
  }
  for (const el of $$('[data-pct]')) {
    const o = lookup(el.dataset.pct);
    const r = $(`[data-range="${el.dataset.pct}"]`);
    if (o) el.textContent = (r && +r.dataset.drag > Date.now() ? r.value : Math.round((o.volume || 0) * 100)) + '%';
  }
  for (const el of $$('[data-bigpct]')) {
    const o = lookup(el.dataset.bigpct);
    const r = $(`[data-range="${el.dataset.bigpct}"]`);
    if (o) el.textContent = r && +r.dataset.drag > Date.now() ? r.value : Math.round((o.volume || 0) * 100);
  }
  for (const el of $$('[data-voldb]')) {
    const o = lookup(el.dataset.voldb);
    if (o && o.volumeDb != null) el.textContent = o.volumeDb.toFixed(1) + ' dB';
  }
  for (const el of $$('[data-mutecard]')) {
    const o = lookup(el.dataset.mutecard);
    if (o) el.classList.toggle('is-muted', !!o.mute);
  }
  for (const el of $$('[data-mute]')) {
    const o = lookup(el.dataset.mute);
    if (!o) continue;
    const want = !!o.mute;
    if (el.classList.contains('danger-on') !== want || !el.dataset.iconSet) {
      el.classList.toggle('danger-on', want);
      el.innerHTML = icon(muteIcon(el.dataset.kind, o), 16);
      el.dataset.iconSet = '1';
    }
  }
}

function lookup(k) {
  return k[0] === 'd' ? devByKey(+k.slice(1)) : sessByKey(+k.slice(1));
}

// ====================================================================== meters

const M = new Map();
let meterEls = [];
let dbEls = [];
let glowEls = [];
let lastText = 0;

function onMeters(m) {
  for (const k in m.d) setTarget('d' + k, m.d[k]);
  for (const k in m.s) setTarget('s' + k, [m.s[k]]);
}

function setTarget(key, arr) {
  let e = M.get(key);
  if (!e) {
    e = { t: [], v: [] };
    M.set(key, e);
  }
  e.t = arr;
}

function collectMeters() {
  meterEls = $$('[data-meter]').map((el) => ({ el, key: el.dataset.meter, ch: el.dataset.ch, cover: el.querySelector('.cover'), peak: el.querySelector('.peak'), pk: 0, pkT: 0 }));
  dbEls = $$('[data-db]').map((el) => ({ el, key: el.dataset.db }));
  glowEls = $$('[data-glow]').map((el) => ({ el, key: el.dataset.glow }));
}

const toPos = (v) => (v <= 0.001 ? 0 : Math.min(1, Math.max(0, (20 * Math.log10(v) + 60) / 60)));
const maxOf = (arr) => arr.reduce((a, b) => (b > a ? b : a), 0);

function frame(now) {
  for (const e of M.values()) {
    for (let i = 0; i < e.t.length; i++) {
      const t = e.t[i] || 0;
      const c = e.v[i] || 0;
      e.v[i] = t > c ? t : c * 0.85 + t * 0.15;
    }
  }
  for (const m of meterEls) {
    const e = M.get(m.key);
    const v = e ? (m.ch === 'max' ? maxOf(e.v) : e.v[+m.ch] || 0) : 0;
    const p = toPos(v);
    m.cover.style.transform = `scaleX(${(1 - p).toFixed(4)})`;
    if (p >= m.pk) {
      m.pk = p;
      m.pkT = now;
    } else if (now - m.pkT > 1200) {
      m.pk = Math.max(p, m.pk - 0.006);
    }
    m.peak.style.left = `calc(${(m.pk * 100).toFixed(2)}% - 2px)`;
    m.peak.style.opacity = m.pk > 0.02 ? '0.9' : '0';
  }
  if (now - lastText > 120) {
    lastText = now;
    for (const d of dbEls) {
      const e = M.get(d.key);
      const v = e ? maxOf(e.v) : 0;
      d.el.textContent = v > 0.00001 ? `${(20 * Math.log10(v)).toFixed(1)} dB` : '-∞ dB';
    }
  }
  for (const g of glowEls) {
    const e = M.get(g.key);
    const p = toPos(e ? maxOf(e.v) : 0);
    g.el.style.setProperty('--lvl', (p * p).toFixed(3));
    g.el.style.setProperty('--lv', p.toFixed(3));
  }
  requestAnimationFrame(frame);
}

// ====================================================================== events

const lastSent = new Map();

function sendVolume(el) {
  const k = el.dataset.range;
  const v = (+el.value / 100).toFixed(3);
  const cmd = `${el.dataset.kind === 'dev' ? 'vol' : 'svol'} ${el.dataset.key} ${v}`;
  const now = Date.now();
  const last = lastSent.get(k) || 0;
  clearTimeout(el._t);
  if (now - last > 40) {
    lastSent.set(k, now);
    window.audio.cmd(cmd);
  } else {
    el._t = setTimeout(() => {
      lastSent.set(k, Date.now());
      window.audio.cmd(cmd);
    }, 45);
  }
}

function bindEvents() {
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b) go(b.dataset.view);
  });

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    const a = b.dataset.action;
    if (a === 'nav') go(b.dataset.view);
    else if (a === 'open') {
      const ok = await window.audio.open(b.dataset.target);
      if (!ok) b.animate([{ transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], { duration: 200 });
    } else if (a === 'admin') {
      window.audio.relaunchAsAdmin();
    } else if (a === 'eqtest') {
      runEqTest(+b.dataset.key);
    } else if (a === 'inputmon-on') {
      window.audio.setSetting('inputMonitor', true);
      if (S.state) S.state.inputMonitor = true;
      render();
    } else if (a === 'default') {
      b.classList.add('pending');
      window.audio.cmd(`default ${b.dataset.role} ${b.dataset.id}`);
    } else if (a === 'mute') {
      const kind = b.dataset.kind;
      const o = kind === 'dev' ? devByKey(+b.dataset.key) : sessByKey(+b.dataset.key);
      if (!o) return;
      o.mute = !o.mute;
      window.audio.cmd(`${kind === 'dev' ? 'mute' : 'smute'} ${o.key} ${o.mute ? 1 : 0}`);
      patch();
    }
  });

  const main = $('#view');
  main.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.matches('[data-range]')) return;
    el.dataset.drag = Date.now() + 60000;
    el.style.setProperty('--val', el.value + '%');
    const o = lookup(el.dataset.range);
    if (o) o.volume = +el.value / 100;
    $$(`[data-pct="${el.dataset.range}"]`).forEach((p) => (p.textContent = el.value + '%'));
    $$(`[data-bigpct="${el.dataset.range}"]`).forEach((p) => (p.textContent = el.value));
    sendVolume(el);
  });
  const release = (e) => {
    const el = e.target;
    if (el.matches && el.matches('[data-range]')) el.dataset.drag = Date.now() + 1500;
  };
  main.addEventListener('change', (e) => {
    release(e);
    const el = e.target;
    if (el.matches('[data-setting]')) {
      const key = el.dataset.setting;
      if (key === 'inputMonitor' && S.state) S.state.inputMonitor = el.checked;
      window.audio.setSetting(key, el.checked).then((s) => {
        S.settings = s;
        render();
      });
    } else if (el.matches('[data-toggle="inactive"]')) {
      S.showInactiveApps = el.checked;
      render();
    }
  });
  main.addEventListener('pointerup', release);

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && /^[1-7]$/.test(e.key)) go(Object.keys(VIEWS)[+e.key - 1]);
  });
}

function go(view) {
  if (!VIEWS[view]) return;
  S.view = view;
  $$('.nav-item').forEach((n) => n.classList.toggle('active', n.dataset.view === view));
  render(true);
}

async function loadEq() {
  S.eq = await window.audio.readEq();
  render();
}

// ====================================================================== start

async function init() {
  $$('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon, 18)));
  bindEvents();

  const r = await window.audio.init();
  S.state = r.state;
  S.inv = r.inv;
  S.icons = r.icons || {};
  S.helper = r.helperRunning;
  S.bt = r.bt;
  S.ghub = r.ghub;
  S.estimates = r.estimates || {};
  S.settings = r.settings || {};

  window.audio.on('audio:state', (st) => {
    S.state = st;
    S.helper = true;
    if (!S.eq && st.eqapo) loadEq();
    render();
  });
  window.audio.on('audio:meters', onMeters);
  window.audio.on('audio:icon', (m) => {
    S.icons[m.path] = m.png;
  });
  window.audio.on('audio:inv', (inv) => {
    S.inv = inv;
    render();
  });
  window.audio.on('audio:helper', (h) => {
    S.helper = h.running;
    renderChrome();
  });
  window.audio.on('audio:eqtest', onEqTestResult);
  window.audio.on('periph:bt', (bt) => {
    S.bt = bt;
    render();
  });
  window.audio.on('periph:estimates', (e) => {
    S.estimates = e || {};
    render();
  });
  window.audio.on('periph:ghub', (g) => {
    S.ghub = g;
    render();
  });
  window.audio.on('eq:changed', (eq) => {
    S.eq = eq;
    render();
  });

  if (S.state && S.state.eqapo) loadEq();
  render(true);
  requestAnimationFrame(frame);
}

init();
