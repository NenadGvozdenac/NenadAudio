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

// Serbian plural forms: 1 aplikacija, 2-4 aplikacije, 5+ aplikacija (11-14 use the "many" form)
function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const S = {
  state: null,
  inv: null,
  icons: {},
  eq: null,
  view: 'overview',
  helper: false,
  showInactiveApps: true,
  sig: '',
};

// ====================================================================== derived data

const FF = {
  0: ['Network', 'Mrežni uređaj'],
  1: ['Speaker', 'Zvučnici'],
  2: ['Cable', 'Linijski priključak'],
  3: ['Headphones', 'Slušalice'],
  4: ['Mic', 'Mikrofon'],
  5: ['Headset', 'Headset'],
  6: ['Phone', 'Slušalica'],
  7: ['Cable', 'Digitalni (passthrough)'],
  8: ['Cable', 'S/PDIF'],
  9: ['Monitor', 'HDMI / DisplayPort'],
  10: ['AudioLines', 'Nepoznat tip'],
};

const allDevices = () => (S.state ? S.state.devices : []);
const devices = (flow, onlyActive = true) => allDevices().filter((d) => d.flow === flow && (!onlyActive || d.state === 1));
const devByKey = (key) => allDevices().find((d) => d.key === key);
const sessions = () => (S.state ? S.state.sessions : []);
const sessByKey = (key) => sessions().find((s) => s.key === key);
const isDefault = (d, role = 'console') => !!S.state && S.state.defaults[`${d.flow}.${role}`] === d.id;
const defaultDev = (flow) => S.state && allDevices().find((d) => d.id === S.state.defaults[`${flow}.console`]);
const devTitle = (d) => d.desc || d.name || 'Nepoznat uređaj';
const ffIcon = (d) => (FF[d.formFactor] || [d.flow === 'capture' ? 'Mic' : 'AudioLines'])[0];
const ffLabel = (d) => (FF[d.formFactor] || [null, d.flow === 'capture' ? 'Ulaz' : 'Izlaz'])[1];

function busLabel(bus) {
  switch ((bus || '').toUpperCase()) {
    case 'HDAUDIO': return 'HD Audio (interni)';
    case 'USB': return 'USB';
    case 'BTHENUM':
    case 'BTHHFENUM':
    case 'BTHLEDEVICE': return 'Bluetooth';
    case 'SWD':
    case 'ROOT':
    case 'MMDEVAPI': return 'Virtuelni';
    default: return bus || '-';
  }
}

const chLabel = (n) => ({ 1: 'Mono', 2: 'Stereo', 4: 'Quad', 6: '5.1', 8: '7.1' })[n] || `${n} kanala`;

function fmtLabel(d) {
  if (!d.rate) return '-';
  const khz = d.rate % 1000 ? (d.rate / 1000).toFixed(1) : d.rate / 1000;
  return `${khz} kHz · ${d.bits}-bit${d.float ? ' float' : ''} · ${chLabel(d.channels)}`;
}

const SLOT_INFO = {
  LFX: ['Pre miksa (LFX)', 0],
  SFX: ['Po strimu (SFX)', 0],
  MFX: ['Po režimu (MFX)', 1],
  GFX: ['Posle miksa (GFX)', 2],
  EFX: ['Na uređaju (EFX)', 2],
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

// Equalizer APO loaded in audiodg.exe? true / false / null (unknown without admin rights)
function eqLoaded() {
  const dg = S.state && S.state.audiodg;
  if (!dg) return null;
  return dg.some((m) => /equalizerapo/i.test(m));
}

// Ordered APO chain for a device. "ignored" marks single-APO entries that Windows most likely
// skips because a composite (multi-APO) entry exists for the same slot.
function apoChain(d) {
  const compositeSlots = new Set(d.apos.filter((a) => a.composite).map((a) => a.slot));
  const loaded = eqLoaded();
  return d.apos
    .map((a) => {
      const v = apoVendor(a);
      let ignored = !a.composite && compositeSlots.has(a.slot);
      if (v.cls === 'eq' && loaded === true) ignored = false;
      if (v.cls === 'eq' && loaded === false) ignored = true;
      if (d.sysFxDisabled === 1) ignored = true;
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
  if (s.system) return 'Sistemski zvuci';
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
  return `<span class="mini-app ${s.state === 1 ? 'active' : ''}" title="${s.state === 1 ? 'Trenutno reprodukuje / snima' : 'Otvorena sesija, trenutno tiho'}">${img}${esc(sessName(s))}</span>`;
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
  if (kind === 'dev') {
    const d = o;
    if (d.flow === 'capture') return d.mute ? 'MicOff' : 'Mic';
  }
  return o.mute ? 'VolumeX' : 'Volume2';
}

function volRow(kind, o) {
  const k = (kind === 'dev' ? 'd' : 's') + o.key;
  const v = Math.round((o.volume == null ? 0 : o.volume) * 100);
  return `<div class="vol-row">
    <button class="btn icon-only ${o.mute ? 'danger-on' : ''}" data-action="mute" data-kind="${kind}" data-key="${o.key}" data-mute="${k}" title="Utišaj / uključi">${icon(muteIcon(kind, o), 16)}</button>
    <input type="range" min="0" max="100" step="1" value="${v}" data-range="${k}" data-kind="${kind}" data-key="${o.key}" style="--val:${v}%" class="${o.mute ? 'is-muted' : ''}">
    <span class="pct" data-pct="${k}">${v}%</span>
  </div>`;
}

function apoChips(d) {
  if (!d.apos.length) return '<span class="muted-text">Bez dodatnih efekata</span>';
  return apoChain(d)
    .map((a) => `<span class="chip ${a.cls} ${a.ignored ? 'strike' : ''}" title="${esc(a.name || '')}\n${esc(a.dll || '')}${a.ignored ? '\nVerovatno se ne primenjuje' : ''}">${esc(a.vendor)} · ${a.slot}${a.composite ? '+' : ''}</span>`)
    .join('');
}

function sysFxLabel(d) {
  if (d.sysFxDisabled === 1) return '<span style="color:var(--warn)">Isključena</span>';
  if (d.sysFxDisabled === 0) return 'Uključena';
  return d.apos.length ? 'Uključena' : '-';
}

// ====================================================================== views: overview

function heroCard(d, flow) {
  if (!d) {
    return `<div class="card hero-card"><div class="empty">${icon(flow === 'render' ? 'Speaker' : 'Mic', 28)}<p>Nema podrazumevanog ${flow === 'render' ? 'izlaza' : 'ulaza'}</p></div></div>`;
  }
  const v = Math.round((d.volume || 0) * 100);
  const chips = [`<span class="chip">${icon('AudioLines', 12)} ${esc(fmtLabel(d))}</span>`, `<span class="chip">${icon('Plug', 12)} ${esc(busLabel(d.bus))}</span>`];
  const vendors = [...new Map(apoChain(d).filter((a) => !a.ignored && a.cls !== 'win').map((a) => [a.vendor, a])).values()];
  vendors.forEach((a) => chips.push(`<span class="chip ${a.cls}">${icon('Sparkles', 12)} ${esc(a.vendor)}</span>`));
  if (flow === 'capture' && v < 25 && !d.mute) chips.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Nizak nivo mikrofona (${v}%)</span>`);
  if (d.mute) chips.push(`<span class="chip bad">${icon('VolumeX', 12)} Utišano</span>`);
  if (flow === 'capture' && !d.monitoring) chips.push(`<span class="chip">${icon('EyeOff', 12)} Merenje ulaza isključeno</span>`);

  return `<div class="card hero-card is-default">
    <div class="hero-top">
      <div class="tile big" data-glow="d${d.key}">${icon(ffIcon(d), 28)}</div>
      <div class="titles">
        <div class="eyebrow">${icon('Star', 12)} ${flow === 'render' ? 'Podrazumevani izlaz' : 'Podrazumevani ulaz'}</div>
        <h2>${esc(devTitle(d))}</h2>
        <div class="sub">${esc(d.iface || '')}</div>
      </div>
      <div class="big-number">
        <div class="v"><span data-bigpct="d${d.key}">${v}</span><small>%</small></div>
        <div class="l">Jačina</div>
        <div class="db" data-voldb="d${d.key}">${d.volumeDb != null ? d.volumeDb.toFixed(1) + ' dB' : ''}</div>
      </div>
    </div>
    <div>
      <div class="level-line"><span>Nivo signala uživo</span><span class="readout" data-db="d${d.key}">-∞ dB</span></div>
      ${meterRows(d, 'lg')}
      ${scaleRow()}
    </div>
    ${volRow('dev', d)}
    <div class="chips">${chips.join('')}</div>
  </div>`;
}

function chainView(d) {
  if (!d) return '<div class="empty">Nema aktivnog izlaza</div>';
  const sess = sessionsOn(d.key).filter((s) => !s.system);
  const playing = sess.filter((s) => s.state === 1);
  const stack = sess.slice(0, 7).map((s) => {
    const png = s.path && S.icons[s.path];
    return `<span class="mini" title="${esc(sessName(s))}">${png ? `<img src="data:image/png;base64,${png}" alt="">` : esc(sessName(s).charAt(0))}</span>`;
  }).join('');

  const nodes = [];
  nodes.push(`<div class="node">
    <div class="k">${icon('AppWindow', 12)} Izvori</div>
    <div class="t">${playing.length} ${plural(playing.length, 'aplikacija svira', 'aplikacije sviraju', 'aplikacija svira')}</div>
    <div class="app-stack">${stack || '<span class="muted-text">Nema otvorenih sesija</span>'}</div>
    <div class="d">${esc(playing.map(sessName).slice(0, 3).join(', ')) || 'Trenutno tišina'}</div>
  </div>`);
  nodes.push(`<div class="node">
    <div class="k">${icon('Combine', 12)} Windows audio engine</div>
    <div class="t">Deljeni režim (shared)</div>
    <div class="d">Sve aplikacije se miksuju u 32-bit float na ${d.rate ? d.rate / 1000 + ' kHz' : '-'}</div>
  </div>`);

  const chain = apoChain(d);
  const effective = chain.filter((a) => !a.ignored);
  const items = chain.map((a) => {
    const slot = SLOT_INFO[a.slot] ? SLOT_INFO[a.slot][0] : a.slot;
    const why = !a.ignored ? '' : d.sysFxDisabled === 1 ? 'poboljšanja isključena' : a.cls === 'eq' && eqLoaded() === false ? 'nije učitan' : 'verovatno ignorisan';
    return `<div class="apo-item ${a.cls} ${a.ignored ? 'ignored' : ''}" title="${esc(slot)}${a.composite ? ', kompozitni slot' : ''}\n${esc(a.name || '')}\n${esc(a.dll || '')}">
      <span class="slot">${a.slot}${a.composite ? '+' : ''}</span><span class="nm">${esc(a.vendor)}</span>${why ? `<span class="why">${why}</span>` : ''}</div>`;
  });
  nodes.push(`<div class="node wide ${effective.some((a) => a.cls === 'eq') ? 'eq' : ''}">
    <div class="k">${icon('Sparkles', 12)} Efekti (APO)</div>
    <div class="t">${chain.length ? `${effective.length} od ${chain.length} se primenjuje` : 'Bez efekata'}</div>
    ${chain.length ? `<div class="apo-list">${items.join('')}</div>` : '<div class="d">Zvuk ide direktno do drajvera</div>'}
  </div>`);
  nodes.push(`<div class="node out">
    <div class="k">${icon(ffIcon(d), 12)} Hardver</div>
    <div class="t">${esc(devTitle(d))}</div>
    <div class="d">${esc(d.iface || '')}<br>${esc(fmtLabel(d))}</div>
  </div>`);

  const link = `<div class="link">${icon('ChevronRight', 16)}</div>`;
  return `<div class="chain">${nodes.join(link)}</div>${eqNotice(d)}`;
}

function eqNotice(d) {
  const st = eqStatus();
  if (!st) return '';
  const mine = st.perDev.find((p) => p.d.key === d.key);
  if (!mine) return '';
  if (st.loaded === true) {
    return `<div class="notice ok">${icon('ShieldCheck', 16)}<div><b>Potvrđeno:</b> EqualizerAPO.dll je učitan u Windows audio engine (audiodg.exe), tvoj EQ se primenjuje.</div></div>`;
  }
  if (st.loaded === false) {
    return `<div class="notice bad">${icon('TriangleAlert', 16)}<div><b>Equalizer APO nije učitan</b> u audio engine iako je registrovan na ovom uređaju. EQ trenutno ne utiče na zvuk. U Configurator-u (Device Selector) uključi "Troubleshooting options" i probaj drugi način instalacije, pa restartuj računar.
      <div><button class="btn sm" data-action="open" data-target="eq-configurator">${icon('ExternalLink', 13)} Otvori Device Selector</button></div></div></div>`;
  }
  if (mine.ignored) {
    return `<div class="notice">${icon('TriangleAlert', 16)}<div><b>Moguće je da se Equalizer APO ne primenjuje.</b> Upisan je u jednostruke APO slotove (${mine.slots.join(', ')}), a Realtek drajver koristi kompozitne slotove, koje Windows tada koristi umesto jednostrukih. Pouzdana provera traži administratorska prava (čitanje modula učitanih u audiodg.exe).
      <div><button class="btn sm" data-action="admin">${icon('Shield', 13)} Proveri kao administrator</button></div></div></div>`;
  }
  return `<div class="notice info">${icon('Info', 16)}<div>Equalizer APO je registrovan na ovom izlazu. Za potvrdu da je zaista učitan pokreni aplikaciju kao administrator.</div></div>`;
}

function viewOverview() {
  const out = defaultDev('render');
  const inp = defaultDev('capture');
  const playing = sessions().filter((s) => s.state === 1 && !s.system);
  const soft = detectSoftware().filter((x) => x.installed).length + (S.state && S.state.eqapo ? 1 : 0);
  const stat = (ic, n, l, view) => `<button class="card stat" data-action="nav" data-view="${view}" style="cursor:pointer;text-align:left">
      <div class="tile">${icon(ic, 20)}</div><div><div class="n">${n}</div><div class="l">${l}</div></div></button>`;
  return `
    <div class="page-head">
      <div><h1>Pregled</h1><p>Šta se trenutno dešava sa zvukom na ovom računaru</p></div>
      <div class="actions">
        <button class="btn" data-action="open" data-target="sound-settings">${icon('Settings2', 15)} Windows zvuk</button>
        <button class="btn" data-action="open" data-target="volume-mixer">${icon('SlidersHorizontal', 15)} Mikser jačine</button>
      </div>
    </div>
    <div class="grid hero">${heroCard(out, 'render')}${heroCard(inp, 'capture')}</div>
    <div class="section-title">Kako zvuk stiže do podrazumevanog izlaza</div>
    <div class="card">${chainView(out)}</div>
    <div class="section-title">Ukratko</div>
    <div class="grid stats">
      ${stat('Speaker', devices('render').length, plural(devices('render').length, 'Aktivan izlaz', 'Aktivna izlaza', 'Aktivnih izlaza'), 'outputs')}
      ${stat('Mic', devices('capture').length, plural(devices('capture').length, 'Aktivan ulaz', 'Aktivna ulaza', 'Aktivnih ulaza'), 'inputs')}
      ${stat('Activity', playing.length, plural(playing.length, 'Aplikacija trenutno svira', 'Aplikacije trenutno sviraju', 'Aplikacija trenutno svira'), 'apps')}
      ${stat('Package', soft, plural(soft, 'Audio program pronađen', 'Audio programa pronađena', 'Audio programa pronađeno'), 'software')}
    </div>`;
}

// ====================================================================== views: devices

function deviceCard(d) {
  const def = isDefault(d, 'console');
  const comm = isDefault(d, 'comm');
  const sess = sessionsOn(d.key).filter((s) => !s.system);
  const badges = [];
  if (def) badges.push(`<span class="chip accent">${icon('Star', 12)} Podrazumevani</span>`);
  if (comm) badges.push(`<span class="chip accent">${icon('Phone', 12)} Komunikacija</span>`);
  if (d.mute) badges.push(`<span class="chip bad">${icon('VolumeX', 12)} Utišano</span>`);
  if (d.flow === 'capture' && d.volume < 0.25 && !d.mute) badges.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Nizak nivo</span>`);
  if (d.flow === 'capture' && !d.monitoring) badges.push(`<span class="chip">${icon('EyeOff', 12)} Merenje isključeno</span>`);

  const actions = [];
  if (!def) actions.push(`<button class="btn sm" data-action="default" data-role="console" data-id="${esc(d.id)}" title="Postavi kao podrazumevani uređaj">${icon('Star', 13)} Podrazumevani</button>`);
  if (!comm) actions.push(`<button class="btn sm icon-only" data-action="default" data-role="comm" data-id="${esc(d.id)}" title="Postavi kao uređaj za komunikaciju (pozivi, Discord...)">${icon('Phone', 13)}</button>`);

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
      <div class="level-line"><span>Nivo signala</span><span class="readout" data-db="d${d.key}">-∞ dB</span></div>
      ${meterRows(d)}
    </div>
    ${volRow('dev', d)}
    <div class="divider"></div>
    <div class="kv">
      <div><div class="k">Format</div><div class="v">${esc(fmtLabel(d))}</div></div>
      <div><div class="k">Veza</div><div class="v">${esc(busLabel(d.bus))}</div></div>
      <div><div class="k">Tip</div><div class="v">${esc(ffLabel(d))}</div></div>
      <div><div class="k">Poboljšanja zvuka</div><div class="v">${sysFxLabel(d)}</div></div>
    </div>
    <div><div class="eyebrow">Efekti (APO lanac)</div><div class="chips">${apoChips(d)}</div></div>
    <div><div class="eyebrow">Aplikacije na ovom ${d.flow === 'render' ? 'izlazu' : 'ulazu'}</div>
      <div class="mini-apps">${sess.length ? sess.map(miniApp).join('') : '<span class="muted-text">Nijedna aplikacija trenutno ne koristi ovaj uređaj</span>'}</div>
    </div>
  </div>`;
}

function inactiveList(flow) {
  const list = devices(flow, false).filter((d) => d.state !== 1);
  if (!list.length) return '';
  const stateLabel = (st) => (st === 2 ? 'Onemogućen' : st === 8 ? 'Nije priključen' : 'Nedostupan');
  return `<details style="margin-top:24px">
    <summary class="section-title" style="margin:0 0 12px">${icon('ChevronRight', 14, 'chev')} Neaktivni uređaji (${list.length})</summary>
    <div class="inactive-list">${list
      .sort((a, b) => devTitle(a).localeCompare(devTitle(b)))
      .map((d) => `<div class="inactive-row">${icon(ffIcon(d), 16)}<span class="name">${esc(devTitle(d))}</span><span>${esc(d.iface || '')}</span><span class="chip" style="margin-left:auto">${stateLabel(d.state)}</span></div>`)
      .join('')}</div>
  </details>`;
}

function viewDevices(flow) {
  const list = devices(flow).sort((a, b) => isDefault(b) - isDefault(a) || devTitle(a).localeCompare(devTitle(b)));
  const isOut = flow === 'render';
  const monitor = S.state ? S.state.inputMonitor : true;
  return `
    <div class="page-head">
      <div><h1>${isOut ? 'Izlazi' : 'Ulazi'}</h1><p>${isOut ? 'Svi aktivni uređaji za reprodukciju, njihov format, efekti i aplikacije koje ih koriste' : 'Mikrofoni i ostali ulazi, nivoi i aplikacije koje snimaju'}</p></div>
      <div class="actions">
        ${isOut ? '' : `<label class="switch" title="Da bi Windows prijavio nivo ulaza, aplikacija drži otvoren strim na mikrofonu. Zbog toga se u traci zadataka vidi ikonica mikrofona."><input type="checkbox" data-setting="inputMonitor" ${monitor ? 'checked' : ''}><span class="track"></span>Merenje nivoa ulaza</label>`}
        <button class="btn" data-action="open" data-target="${isOut ? 'mmsys' : 'mmsys-rec'}">${icon('ExternalLink', 15)} Kontrolna tabla zvuka</button>
      </div>
    </div>
    ${!isOut && monitor ? `<div class="notice info" style="margin:0 0 18px">${icon('Info', 16)}<div>Dok je merenje uključeno, Windows prikazuje da NenadAudio koristi mikrofon. Zvuk se ne snima i ne čuva, koristi se samo za prikaz nivoa.</div></div>` : ''}
    ${list.length ? `<div class="grid two">${list.map(deviceCard).join('')}</div>` : `<div class="empty">Nema aktivnih ${isOut ? 'izlaza' : 'ulaza'}</div>`}
    ${inactiveList(flow)}`;
}

// ====================================================================== views: apps

function appRow(s) {
  const cat = window.findCatalogByProc(s.proc);
  const meta = [s.proc ? `${s.proc}.exe` : null, s.pid ? `PID ${s.pid}` : null, cat && cat.name !== sessName(s) ? cat.name : null].filter(Boolean).join(' · ');
  return `<div class="app-row ${s.state === 1 ? '' : 'inactive'}">
    ${sessTile(s)}
    <div style="min-width:0"><div class="name">${esc(sessName(s))}</div><div class="meta">${esc(meta || 'Windows')}</div></div>
    <div>${s.state === 1 ? '<span class="chip ok"><span class="pulse-dot"></span>Aktivna</span>' : '<span class="chip">Tiho</span>'}</div>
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
      <div><h1>Aplikacije</h1><p>Koja aplikacija koristi koji izlaz ili ulaz, i koliko je glasna</p></div>
      <div class="actions">
        <label class="switch"><input type="checkbox" data-toggle="inactive" ${S.showInactiveApps ? 'checked' : ''}><span class="track"></span>Prikaži i tihe sesije</label>
        <button class="btn" data-action="open" data-target="volume-mixer">${icon('ExternalLink', 15)} Windows mikser</button>
      </div>
    </div>
    ${groups.length ? groups.map((g) => `<div class="app-group">
      <div class="app-group-head">${icon(ffIcon(g.d), 16)}<strong>${esc(devTitle(g.d))}</strong><span>${esc(g.d.iface || '')}</span>
        <span class="chip" style="margin-left:4px">${g.d.flow === 'render' ? 'Izlaz' : 'Ulaz'}</span>
        ${isDefault(g.d) ? `<span class="chip accent">${icon('Star', 12)} Podrazumevani</span>` : ''}</div>
      <div class="app-list">${g.list.map(appRow).join('')}</div>
    </div>`).join('') : '<div class="empty">Nijedna aplikacija trenutno nema audio sesiju</div>'}`;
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
  // grid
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
    <thead><tr><th>#</th><th>Tip</th><th class="num">Frekvencija</th><th class="num">Gain</th><th class="num">Q</th></tr></thead>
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
  st.perDev.forEach((p) => chips.push(`<span class="chip ${p.ignored ? 'warn' : 'eq'}">${icon(ffIcon(p.d), 12)} ${esc(devTitle(p.d))} · ${esc(p.d.iface || '')}${p.d.state !== 1 ? ' (neaktivan)' : ''}</span>`));
  if (!st.perDev.length) chips.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Nije instaliran ni na jednom uređaju</span>`);
  if (st.loaded === true) chips.push(`<span class="chip ok">${icon('ShieldCheck', 12)} Učitan u audio engine</span>`);
  else if (st.loaded === false) chips.push(`<span class="chip bad">${icon('TriangleAlert', 12)} Nije učitan u audio engine</span>`);
  else chips.push(`<span class="chip">${icon('Shield', 12)} Učitavanje nije provereno</span>`);
  if (eq) {
    const pre = eq.preamps.reduce((a, p) => a + p.gain, 0);
    chips.push(`<span class="chip">Preamp ${pre.toFixed(1)} dB</span>`);
    chips.push(`<span class="chip">${eq.filters.filter((f) => f.on).length} aktivnih filtera</span>`);
    if (eq.devices.length) chips.push(`<span class="chip warn">Device: ${esc(eq.devices.join(', '))}</span>`);
  }
  const defOut = defaultDev('render');
  const notice = defOut && st.perDev.some((p) => p.d.key === defOut.key)
    ? eqNotice(defOut)
    : `<div class="notice">${icon('Info', 16)}<div>Equalizer APO nije instaliran na trenutno podrazumevanom izlazu${defOut ? ` (<b>${esc(devTitle(defOut))}</b>)` : ''}, pa ne utiče na zvuk koji ide tamo.</div></div>`;

  return `<div class="card eq-card">
    <div class="card-head">
      <div class="tile big" style="background:linear-gradient(135deg, rgba(244,114,182,0.22), rgba(167,139,250,0.16));color:#fbcfe8">${icon('AudioWaveform', 26)}</div>
      <div class="titles">
        <div class="eyebrow">Sistemski ekvilajzer (APO)</div>
        <h3 style="font-size:20px">Equalizer APO <span style="color:var(--dim);font-weight:400;font-size:14px">${prog && prog.v ? 'v' + esc(prog.v) : ''}</span></h3>
        <div class="sub">${esc(st.eq.configPath || '')}\\config.txt${main ? ' · izmenjen ' + new Date(main.modified).toLocaleString('sr-Latn-RS') : ''}</div>
        <div class="chips" style="margin-top:10px">${chips.join('')}</div>
      </div>
      <div class="dev-actions">
        <button class="btn primary" data-action="open" data-target="eq-editor">${icon('SlidersHorizontal', 15)} Editor</button>
        <button class="btn" data-action="open" data-target="eq-configurator" title="Izbor uređaja na kojima je Equalizer APO instaliran">${icon('Settings2', 15)} Uređaji</button>
        <button class="btn icon-only" data-action="open" data-target="eq-folder" title="Otvori folder sa konfiguracijom">${icon('FolderOpen', 15)}</button>
      </div>
    </div>
    ${notice}
    ${eq ? `<div class="eq-layout">
      <div class="chart-wrap">${eqChart(eq)}
        <div class="chart-legend">
          <span><i style="background:linear-gradient(90deg,#38bdf8,#a78bfa)"></i>Kriva filtera</span>
          <span><i style="background:repeating-linear-gradient(90deg,#94a3b8 0 4px,transparent 4px 7px)"></i>Sa preamp-om (stvarni nivo)</span>
          <span>Frekvencijski odziv izračunat iz config.txt (48 kHz)</span>
        </div>
      </div>
      <div>${filterTable(eq)}
        ${eq.other.length ? `<div class="eyebrow" style="margin-top:16px">Ostale komande</div><div class="chips">${eq.other.map((o) => `<span class="chip">${esc(o.line)}</span>`).join('')}</div>` : ''}
        ${eq.errors.length ? `<div class="notice bad">${icon('TriangleAlert', 16)}<div>${eq.errors.map(esc).join('<br>')}</div></div>` : ''}
      </div>
    </div>` : '<div class="empty" style="margin-top:16px">Učitavam konfiguraciju...</div>'}
  </div>`;
}

function softCard(x) {
  const { c } = x;
  const chips = [];
  if (x.installed) chips.push(`<span class="chip">${icon('Package', 12)} Instaliran${x.version ? ' v' + esc(x.version) : ''}</span>`);
  if (x.running) chips.push(`<span class="chip ok"><span class="pulse-dot"></span>Pokrenut</span>`);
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
    where.push(`<div class="where-row">${icon(d.flow === 'render' ? 'Speaker' : 'Mic', 14)}<span>${d.flow === 'render' ? 'Izlaz' : 'Ulaz'}: <b>${esc(devTitle(d))}</b></span>${e.active ? '<span class="chip ok" style="margin-left:auto"><span class="pulse-dot"></span>aktivno</span>' : '<span class="chip" style="margin-left:auto">tiho</span>'}</div>`);
  }
  x.apoDevs.forEach((d) => {
    const used = apoChain(d).filter((a) => c.apo.test(`${a.name || ''} ${a.dll || ''}`));
    where.push(`<div class="where-row">${icon('Sparkles', 14)}<span>Efekti na: <b>${esc(devTitle(d))}</b></span><span class="chip rtk" style="margin-left:auto">${used.map((a) => a.slot).join(' · ')}</span></div>`);
  });
  return `<div class="card soft-card">
    <div class="card-head">
      <div class="tile">${icon(c.icon || 'Package', 20)}</div>
      <div class="titles"><h3>${esc(c.name)}</h3><div class="sub">${esc(c.kind)}</div></div>
    </div>
    <div class="chips">${chips.join('')}</div>
    <p>${esc(c.desc)}</p>
    ${where.length ? `<div class="where">${where.join('')}</div>` : '<span class="muted-text">Trenutno ne koristi nijedan audio uređaj</span>'}
    ${c.open ? `<div class="foot"><button class="btn sm" data-action="open" data-target="${c.open}">${icon('ExternalLink', 13)} Otvori</button></div>` : ''}
  </div>`;
}

function viewSoftware() {
  const soft = detectSoftware().sort((a, b) => (b.sess.length + b.apoDevs.length > 0) - (a.sess.length + a.apoDevs.length > 0) || b.running - a.running || a.c.name.localeCompare(b.c.name));
  const devRows = [...devices('render'), ...devices('capture')]
    .map((d) => `<div class="inactive-row" style="color:var(--text)">${icon(ffIcon(d), 16)}<span class="name" style="opacity:1;min-width:220px">${esc(devTitle(d))}</span><span style="color:var(--muted);min-width:200px">${esc(d.iface || '')}</span><div class="chips" style="margin-left:auto;justify-content:flex-end">${apoChips(d)}</div></div>`)
    .join('');
  return `
    <div class="page-head">
      <div><h1>Softver i efekti</h1><p>Audio programi na ovom računaru, gde su aktivni i kako menjaju zvuk</p></div>
      <div class="actions">${S.state && !S.state.admin ? `<button class="btn" data-action="admin">${icon('Shield', 15)} Proveri kao administrator</button>` : ''}</div>
    </div>
    ${eqCard()}
    <div class="section-title">Efekti (APO) po uređaju</div>
    <div class="inactive-list">${devRows}</div>
    <div class="notice info" style="margin-top:10px">${icon('Info', 16)}<div>APO (Audio Processing Object) su efekti koje Windows učitava u audio engine za svaki uređaj. <b>SFX</b> se primenjuje po strimu, <b>MFX</b> po režimu, <b>EFX</b> na ceo uređaj posle miksa. Oznaka <b>+</b> znači kompozitni (višestruki) slot. Precrtani efekti se verovatno ne primenjuju.</div></div>
    <div class="section-title">Pronađen audio softver</div>
    ${soft.length ? `<div class="grid soft">${soft.map(softCard).join('')}</div>` : '<div class="empty">Skeniram instalirane programe...</div>'}`;
}

// ====================================================================== rendering

const VIEWS = {
  overview: viewOverview,
  outputs: () => viewDevices('render'),
  inputs: () => viewDevices('capture'),
  apps: viewApps,
  software: viewSoftware,
};

function signature() {
  const st = S.state;
  if (!st) return 'none';
  const devs = st.devices.map((d) => [d.key, d.state, d.name, d.apos.length, d.sysFxDisabled, d.monitoring, d.rate, d.bits, d.mute, d.flow === 'capture' && d.volume < 0.25].join(':')).join('|');
  const sess = st.sessions.map((s) => [s.key, s.devKey, s.state, s.pid, S.icons[s.path] ? 1 : 0].join(':')).join('|');
  const extra = S.view === 'software' ? ((st.procs || []).length + ':' + (S.inv ? S.inv.programs.length + ':' + S.inv.appx.length : 0)) : '';
  return [S.view, devs, sess, JSON.stringify(st.defaults), st.admin, st.inputMonitor, JSON.stringify(st.audiodg), S.eq ? S.eq.files.map((f) => f.modified).join() + S.eq.filters.length : '', S.showInactiveApps, extra].join('#');
}

function isDragging() {
  return $$('[data-range]').some((el) => +el.dataset.drag > Date.now());
}

function render(force = false) {
  renderChrome();
  if (!S.state) {
    $('#view').innerHTML = `<div class="empty" style="margin-top:80px">${icon('RefreshCw', 26)}<p>Povezujem se sa Windows audio sistemom...</p></div>`;
    return;
  }
  const sig = signature();
  if (force || (sig !== S.sig && !isDragging())) {
    const main = $('#view');
    const scroll = main.scrollTop;
    const openDetails = $$('details', main).map((d) => d.open);
    main.innerHTML = `<div class="${force ? 'fade-in' : ''}">${VIEWS[S.view]()}</div>`;
    $$('details', main).forEach((d, i) => { if (openDetails[i]) d.open = true; });
    if (!force) main.scrollTop = scroll;
    else main.scrollTop = 0;
    S.sig = sig;
    collectMeters();
  }
  patch();
}

function renderChrome() {
  const live = $('#live');
  const n = allDevices().filter((d) => d.state === 1).length;
  live.classList.toggle('on', S.helper && !!S.state);
  $('#live-text').textContent = S.helper && S.state ? `Uživo · ${n} aktivnih uređaja` : 'Povezivanje...';

  $('#count-outputs').textContent = S.state ? devices('render').length : '';
  $('#count-inputs').textContent = S.state ? devices('capture').length : '';
  const playing = sessions().filter((s) => s.state === 1 && !s.system).length;
  $('#count-apps').textContent = S.state ? playing : '';
  $('#count-software').textContent = S.inv ? detectSoftware().filter((x) => x.installed).length + (S.state && S.state.eqapo ? 1 : 0) : '';

  const admin = S.state && S.state.admin;
  const loaded = eqLoaded();
  $('#side-status').innerHTML = `
    <div class="row">${icon('Activity', 14)}<span>Audio servis: ${S.helper ? '<span class="ok-text">povezan</span>' : '<span class="warn-text">ponovo pokrećem</span>'}</span></div>
    <div class="row">${icon('Shield', 14)}<span>Prava: ${admin ? '<span class="ok-text">administrator</span>' : 'standardni korisnik'}</span></div>
    ${S.state && S.state.eqapo ? `<div class="row">${icon('AudioWaveform', 14)}<span>Equalizer APO: ${loaded === true ? '<span class="ok-text">učitan</span>' : loaded === false ? '<span class="warn-text">nije učitan</span>' : 'nije provereno'}</span></div>` : ''}
    ${S.state && !admin ? `<button class="btn sm" data-action="admin" style="justify-content:center">${icon('Shield', 13)} Pokreni kao administrator</button>` : ''}`;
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
    g.el.style.setProperty('--lvl', (toPos(e ? maxOf(e.v) : 0) ** 2).toFixed(3));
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
    } else if (a === 'default') {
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
    if (el.matches('[data-setting="inputMonitor"]')) {
      window.audio.setSetting('inputMonitor', el.checked);
      if (S.state) S.state.inputMonitor = el.checked;
      render();
    } else if (el.matches('[data-toggle="inactive"]')) {
      S.showInactiveApps = el.checked;
      render();
    }
  });
  main.addEventListener('pointerup', release);

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && /^[1-5]$/.test(e.key)) go(Object.keys(VIEWS)[+e.key - 1]);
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
  window.audio.on('eq:changed', (eq) => {
    S.eq = eq;
    render();
  });

  if (S.state && S.state.eqapo) loadEq();
  render(true);
  requestAnimationFrame(frame);
}

init();
