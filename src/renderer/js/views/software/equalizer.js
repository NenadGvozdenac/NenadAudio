// Equalizer APO card: where it is installed, whether it is applied, the curve and the filter table.
import { esc, icon } from '../../core/dom.js';
import { store } from '../../core/store.js';
import { devTitle, deviceIcon } from '../../domain/audio.js';
import { eqResponse, eqValueAt } from '../../domain/eq-math.js';
import { fmtHz, plural } from '../../domain/format.js';
import { defaultDevice, eqProgram, eqStatus, eqVerifiedBy } from '../../state/selectors.js';

const FILTER_NAMES = { PK: 'Peak', LSC: 'Low shelf', HSC: 'High shelf', LS: 'Low shelf', HS: 'High shelf', LP: 'Low-pass', HP: 'High-pass', LPQ: 'Low-pass', HPQ: 'High-pass', BP: 'Band-pass', NO: 'Notch', AP: 'All-pass' };
const filterName = (f) => FILTER_NAMES[f.type.split(' ')[0]] || f.type;
const totalPreamp = (eq) => eq.preamps.reduce((a, p) => a + p.gain, 0);
const signedDb = (v) => (v > 0 ? '+' : '') + v.toFixed(1) + ' dB';

const DEVICE_SELECTOR_HINT = 'In the Device Selector, enable "Troubleshooting options", try a different install mode, then restart the computer.';

// ---------------------------------------------------------------------- notices

function testButton(d, label = 'Test with a tone') {
  return `<button class="btn sm" data-action="eqtest" data-key="${d.key}" title="Plays a quiet 1.5 second test tone on this output and records it back to measure the EQ. No admin rights needed.">${icon('AudioWaveform', 13)} ${label}</button>`;
}

const notice = (cls, iconName, html) => `<div class="notice ${cls}">${icon(iconName, 16)}<div>${html}</div></div>`;
const deviceSelectorButton = `<button class="btn sm" data-action="open" data-target="eq-configurator">${icon('ExternalLink', 13)} Open Device Selector</button>`;

function toneTestNotice(d) {
  const t = store.eqTest;
  if (!t || t.devKey !== d.key) return null;
  const numbers = t.measured != null
    ? `Test tones at ${fmtHz(t.f1)} and ${fmtHz(t.f2)}: measured difference <b>${signedDb(t.measured)}</b>, your EQ curve predicts <b>${signedDb(t.expected)}</b>.`
    : '';
  switch (t.verdict) {
    case undefined:
      return notice('info', 'AudioWaveform', `<b>Testing...</b> Playing a quiet test tone on ${esc(devTitle(d))} and recording it back.`);
    case 'active':
      return notice('ok', 'ShieldCheck', `<b>Verified: Equalizer APO is processing this output.</b> ${numbers}`);
    case 'inactive':
      return notice('bad', 'TriangleAlert', `<b>Equalizer APO is not processing this output.</b> ${numbers} Both tones came out at the same level, so the EQ has no effect. ${DEVICE_SELECTOR_HINT}
        <div>${deviceSelectorButton} ${testButton(d, 'Test again')}</div>`);
    case 'noisy':
      return notice('', 'TriangleAlert', `<b>Test unclear:</b> other audio was too loud at the test frequencies. Pause music or games for a moment and test again.<div>${testButton(d, 'Test again')}</div>`);
    case 'flat':
      return notice('', 'Info', 'The EQ curve is almost flat, so a tone test cannot tell whether it is applied. Use the administrator check instead.');
    case 'error':
      return notice('bad', 'TriangleAlert', `<b>Test failed:</b> ${esc(t.error)}<div>${testButton(d, 'Test again')}</div>`);
    default:
      return notice('', 'TriangleAlert', `<b>Test unclear.</b> ${numbers} Other effects on this device (for example Realtek) may also change the level. Try again with no other audio playing.<div>${testButton(d, 'Test again')}</div>`);
  }
}

function statusNotice(d, st) {
  if (!st.perDevice.some((p) => p.d.key === d.key)) return '';
  if (eqVerifiedBy() === 'audiodg') {
    return st.loaded
      ? notice('ok', 'ShieldCheck', '<b>Confirmed:</b> EqualizerAPO.dll is loaded in the Windows audio engine (audiodg.exe), so your EQ is being applied.')
      : notice('bad', 'TriangleAlert', `<b>Equalizer APO is not loaded</b> in the audio engine even though it is registered on this device, so the EQ currently has no effect on the sound. ${DEVICE_SELECTOR_HINT}<div>${deviceSelectorButton}</div>`);
  }
  return toneTestNotice(d) || notice('info', 'Info', `<b>Equalizer APO is registered on this output, but not verified yet.</b> The tone test plays a quiet 1.5 second tone and records the output back to check that the EQ curve is really applied. No administrator rights needed.
    <div>${testButton(d)} <button class="btn sm" data-action="admin">${icon('Shield', 13)} Check as administrator</button></div>`);
}

// ---------------------------------------------------------------------- chart and table

function responseChart(eq) {
  const W = 1000, H = 300, L = 46, R = 14, T = 14, B = 30;
  const pw = W - L - R, ph = H - T - B;
  const resp = eqResponse(eq, 300);
  const pre = totalPreamp(eq);
  const maxAbs = Math.max(6, ...resp.map((p) => Math.abs(p.db)), ...resp.map((p) => Math.abs(p.db + pre)));
  const range = Math.ceil((maxAbs + 1) / 6) * 6;
  const x = (f) => L + ((Math.log10(f) - Math.log10(20)) / 3) * pw;
  const y = (db) => T + ((range - db) / (2 * range)) * ph;

  const parts = [`<defs>
    <linearGradient id="eqStroke" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#38bdf8"/><stop offset="1" stop-color="#a78bfa"/></linearGradient>
    <linearGradient id="eqFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.28"/><stop offset="1" stop-color="#a78bfa" stop-opacity="0.02"/></linearGradient>
  </defs>`];
  const majors = [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000];
  for (let dec = 10; dec <= 10000; dec *= 10) {
    for (let m = 1; m <= 9; m++) {
      const f = dec * m;
      if (f < 20 || f > 20000) continue;
      const major = majors.includes(f);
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
    const withPre = resp.map((p) => `${x(p.f).toFixed(1)},${y(p.db + pre).toFixed(1)}`);
    parts.push(`<path d="M${withPre.join(' L')}" fill="none" stroke="#94a3b8" stroke-width="1.5" stroke-dasharray="5 5" opacity="0.7"/>`);
  }
  parts.push(`<path d="M${pts.join(' L')}" fill="none" stroke="url(#eqStroke)" stroke-width="3" stroke-linejoin="round"/>`);
  eq.filters.forEach((f, i) => {
    if (!f.on || !f.fc || f.fc < 20 || f.fc > 20000) return;
    const cx = x(f.fc), cy = y(eqValueAt(eq, f.fc));
    parts.push(`<g><title>${esc(f.label)}: ${filterName(f)} ${fmtHz(f.fc)}${f.gain != null ? ', ' + f.gain + ' dB' : ''}${f.q != null ? ', Q ' + f.q : ''}</title>
      <circle cx="${cx}" cy="${cy}" r="11" fill="#0d1016" stroke="${(f.gain || 0) >= 0 ? '#34d399' : '#fb7185'}" stroke-width="2"/>
      <text x="${cx}" y="${cy + 4}" fill="#e7eaf0" font-size="11" font-weight="700" text-anchor="middle">${i + 1}</text></g>`);
  });
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="Segoe UI, sans-serif">${parts.join('')}</svg>`;
}

const gainClass = (g) => (g > 0 ? 'gain-pos' : g < 0 ? 'gain-neg' : '');

function filterTable(eq) {
  const pre = totalPreamp(eq);
  const rows = eq.filters.map((f, i) => `<tr class="${f.on ? '' : 'off'}">
      <td>${i + 1}</td>
      <td><span class="type-tag" title="${esc(filterName(f))}">${esc(f.type)}</span></td>
      <td class="num">${fmtHz(f.fc)}</td>
      <td class="num ${gainClass(f.gain)}">${f.gain != null ? signedDb(f.gain) : '-'}</td>
      <td class="num">${f.q != null ? f.q : f.bw != null ? f.bw + ' oct' : '-'}</td>
    </tr>`).join('');
  return `<table class="ftable">
    <thead><tr><th>#</th><th>Type</th><th class="num">Frequency</th><th class="num">Gain</th><th class="num">Q</th></tr></thead>
    <tbody>
      <tr><td>${icon('Volume2', 13)}</td><td><span class="type-tag">PREAMP</span></td><td class="num">-</td><td class="num ${gainClass(pre)}">${signedDb(pre)}</td><td class="num">-</td></tr>
      ${rows}
    </tbody>
  </table>`;
}

// ---------------------------------------------------------------------- card

function statusChips(st, eq) {
  const chips = st.perDevice.map((p) => `<span class="chip ${p.ignored ? 'warn' : 'eq'}">${icon(deviceIcon(p.d), 12)} ${esc(devTitle(p.d))} · ${esc(p.d.iface || '')}${p.d.state !== 1 ? ' (inactive)' : ''}</span>`);
  if (!st.perDevice.length) chips.push(`<span class="chip warn">${icon('TriangleAlert', 12)} Not installed on any device</span>`);
  if (st.loaded === true && eqVerifiedBy() === 'audiodg') chips.push(`<span class="chip ok">${icon('ShieldCheck', 12)} Loaded in audio engine</span>`);
  else if (st.loaded === true) chips.push(`<span class="chip ok">${icon('AudioWaveform', 12)} Verified by tone test</span>`);
  else if (st.loaded === false) chips.push(`<span class="chip bad">${icon('TriangleAlert', 12)} Not applied</span>`);
  else chips.push(`<span class="chip">${icon('Shield', 12)} Not verified yet</span>`);
  if (eq) {
    const n = eq.filters.filter((f) => f.on).length;
    chips.push(`<span class="chip">Preamp ${totalPreamp(eq).toFixed(1)} dB</span>`);
    chips.push(`<span class="chip">${n} active ${plural(n, 'filter', 'filters')}</span>`);
    if (eq.devices.length) chips.push(`<span class="chip warn">Device: ${esc(eq.devices.join(', '))}</span>`);
  }
  return chips;
}

function details(eq) {
  if (!eq) return '<div class="empty" style="margin-top:16px">Loading configuration...</div>';
  return `<div class="eq-layout">
    <div class="chart-wrap">${responseChart(eq)}
      <div class="chart-legend">
        <span><i style="background:linear-gradient(90deg,#38bdf8,#a78bfa)"></i>Filter curve</span>
        <span><i style="background:repeating-linear-gradient(90deg,#94a3b8 0 4px,transparent 4px 7px)"></i>With preamp (actual level)</span>
        <span>Frequency response computed from config.txt (48 kHz)</span>
      </div>
    </div>
    <div>${filterTable(eq)}
      ${eq.other.length ? `<div class="eyebrow" style="margin-top:16px">Other commands</div><div class="chips">${eq.other.map((o) => `<span class="chip">${esc(o.line)}</span>`).join('')}</div>` : ''}
      ${eq.errors.length ? notice('bad', 'TriangleAlert', eq.errors.map(esc).join('<br>')) : ''}
    </div>
  </div>`;
}

export function equalizerCard() {
  const st = eqStatus();
  if (!st) return '';
  const eq = store.eq;
  const prog = eqProgram();
  const configFile = eq && eq.files[0];
  const output = defaultDevice('render');
  const outputNotice = output && st.perDevice.some((p) => p.d.key === output.key)
    ? statusNotice(output, st)
    : notice('', 'Info', `Equalizer APO is not installed on the current default output${output ? ` (<b>${esc(devTitle(output))}</b>)` : ''}, so it does not affect the audio going there.`);

  return `<div class="card eq-card">
    <div class="card-head">
      <div class="tile big eq-tile">${icon('AudioWaveform', 26)}</div>
      <div class="titles">
        <div class="eyebrow">System-wide equalizer (APO)</div>
        <h3 class="eq-title">Equalizer APO <span>${prog && prog.v ? 'v' + esc(prog.v) : ''}</span></h3>
        <div class="sub">${esc(st.eq.configPath || '')}\\config.txt${configFile ? ' · modified ' + new Date(configFile.modified).toLocaleString('en-GB') : ''}</div>
        <div class="chips" style="margin-top:10px">${statusChips(st, eq).join('')}</div>
      </div>
      <div class="dev-actions">
        <button class="btn primary" data-action="nav" data-view="equalizer">${icon('Spline', 15)} Edit curve</button>
        <button class="btn" data-action="open" data-target="eq-editor" title="Open the Editor that comes with Equalizer APO">${icon('SlidersHorizontal', 15)} APO Editor</button>
        <button class="btn" data-action="open" data-target="eq-configurator" title="Choose the devices Equalizer APO is installed on">${icon('Settings2', 15)} Devices</button>
        <button class="btn icon-only" data-action="open" data-target="eq-folder" title="Open the configuration folder">${icon('FolderOpen', 15)}</button>
      </div>
    </div>
    ${outputNotice}
    ${details(eq)}
  </div>`;
}
