// "Update ready" toast: counts down and restarts into the new version, unless the user picks "Later"
// (then it installs on the next quit). While the window is hidden in the tray the main process
// installs right away without asking.
import { $, esc, icon } from '../core/dom.js';
import { api } from '../core/api.js';
import { store } from '../core/store.js';

const COUNTDOWN_S = 10;

let timer = null;
let remaining = 0;
let postponedVersion = null;

function stopCountdown() {
  clearInterval(timer);
  timer = null;
}

function startCountdown() {
  remaining = COUNTDOWN_S;
  timer = setInterval(() => {
    remaining -= 1;
    if (remaining <= 0) installNow();
    else renderUpdateToast();
  }, 1000);
}

export function installNow() {
  stopCountdown();
  api.update.install();
}

export function postponeUpdate() {
  stopCountdown();
  postponedVersion = store.update && store.update.version;
  renderUpdateToast();
}

export function renderUpdateToast() {
  const u = store.update || {};
  const el = $('#update-toast');
  if (u.state !== 'ready' || postponedVersion === u.version) {
    stopCountdown();
    el.classList.remove('show');
    return;
  }
  if (!timer) startCountdown();
  el.innerHTML = `
    <div class="toast-icon">${icon('Download', 18)}</div>
    <div class="toast-text"><b>Nenad Utility ${esc(u.version)} is ready</b><span>Restarting to update in ${remaining} s</span></div>
    <button class="btn sm primary" data-action="update-now">${icon('RefreshCw', 13)} Restart now</button>
    <button class="btn sm" data-action="update-later" title="Install when you quit the app">Later</button>`;
  el.classList.add('show');
}
