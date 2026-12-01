// User actions: delegated click / input / change handlers and the commands they send.
import { $, $$ } from '../core/dom.js';
import { api } from '../core/api.js';
import { store, update } from '../core/store.js';
import { planEqTest, judgeEqTest } from '../domain/eq-test.js';
import { defaultDevice, lookupByKey } from '../state/selectors.js';
import { patchVolumes } from '../components/volume.js';
import { VIEWS, go, render } from './router.js';
import { installNow, postponeUpdate } from './update-toast.js';

const VOLUME_SEND_MS = 40; // throttle for slider updates

// ---------------------------------------------------------------------- Equalizer APO tone test

export function runEqTest(deviceKey) {
  const plan = planEqTest(store.eq);
  if (!plan || plan.flat) {
    update({ eqTest: { devKey: deviceKey, verdict: 'flat' } });
    return;
  }
  update({ eqTest: { devKey: deviceKey, running: true, ...plan } });
  api.audio.runEqTest(deviceKey, plan.f1, plan.f2);
}

export function onEqTestResult(result) {
  const current = store.eqTest && store.eqTest.devKey === result.key ? store.eqTest : { devKey: result.key };
  update({ eqTest: judgeEqTest(current, result) });
}

export function runEqTestOnActiveOutput() {
  const d = defaultDevice('render');
  if (d) runEqTest(d.key);
}

// ---------------------------------------------------------------------- settings

async function changeSetting(key, value) {
  if (key === 'inputMonitor' && store.state) store.state.inputMonitor = value;
  update({ settings: await api.settings.set(key, value) });
}

// ---------------------------------------------------------------------- volume sliders

const lastSent = new Map();

function sendVolume(el) {
  const k = el.dataset.range;
  const target = el.dataset.kind === 'dev' ? 'device' : 'session';
  const send = () => {
    lastSent.set(k, Date.now());
    api.audio.setVolume(target, +el.dataset.key, +el.value / 100);
  };
  clearTimeout(el._sendTimer);
  if (Date.now() - (lastSent.get(k) || 0) > VOLUME_SEND_MS) send();
  else el._sendTimer = setTimeout(send, VOLUME_SEND_MS + 5);
}

function onSliderInput(el) {
  el.dataset.drag = Date.now() + 60000;
  el.style.setProperty('--val', el.value + '%');
  const o = lookupByKey(el.dataset.range);
  if (o) o.volume = +el.value / 100;
  $$(`[data-pct="${el.dataset.range}"]`).forEach((p) => (p.textContent = el.value + '%'));
  $$(`[data-bigpct="${el.dataset.range}"]`).forEach((p) => (p.textContent = el.value));
  sendVolume(el);
}

function releaseSlider(el) {
  if (el.matches && el.matches('[data-range]')) el.dataset.drag = Date.now() + 1500;
}

// ---------------------------------------------------------------------- clicks

const CLICK_ACTIONS = {
  nav: (b) => go(b.dataset.view),
  admin: () => api.system.relaunchAsAdmin(),
  eqtest: (b) => runEqTest(+b.dataset.key),
  'inputmon-on': () => changeSetting('inputMonitor', true),
  'update-now': installNow,
  'update-later': postponeUpdate,
  async 'update-check'() {
    update({ update: await api.update.check() });
  },
  async open(b) {
    const ok = await api.system.open(b.dataset.target);
    if (!ok) b.animate([{ transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'none' }], { duration: 200 });
  },
  default(b) {
    b.classList.add('pending');
    api.audio.setDefault(b.dataset.role, b.dataset.id);
  },
  mute(b) {
    const kind = b.dataset.kind;
    const o = lookupByKey((kind === 'dev' ? 'd' : 's') + b.dataset.key);
    if (!o) return;
    o.mute = !o.mute; // optimistic; the next state update confirms it
    api.audio.setMute(kind === 'dev' ? 'device' : 'session', o.key, o.mute);
    patchVolumes();
  },
};

export function bindActions() {
  $('#nav').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (b && !b.dataset.action) go(b.dataset.view);
  });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (b && CLICK_ACTIONS[b.dataset.action]) CLICK_ACTIONS[b.dataset.action](b);
  });

  const main = $('#view');
  main.addEventListener('input', (e) => {
    if (e.target.matches('[data-range]')) onSliderInput(e.target);
  });
  main.addEventListener('pointerup', (e) => releaseSlider(e.target));
  main.addEventListener('change', (e) => {
    const el = e.target;
    releaseSlider(el);
    if (el.matches('[data-setting]')) changeSetting(el.dataset.setting, el.checked);
    else if (el.matches('[data-toggle="silent-sessions"]')) {
      store.showSilentSessions = el.checked;
      render();
    }
  });

  window.addEventListener('keydown', (e) => {
    const views = Object.keys(VIEWS);
    if (e.ctrlKey && /^[1-9]$/.test(e.key) && +e.key <= views.length) go(views[+e.key - 1]);
  });
}
