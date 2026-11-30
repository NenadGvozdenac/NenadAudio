// Sidebar: page counters, the compact battery list and the administrator button.
import { $, esc, icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { batteryColor, KIND_ICON } from '../domain/peripherals.js';
import { devices, installedSoftwareCount, peripherals, playingSessions } from '../state/selectors.js';

function batteryRows(list) {
  return list.map((p) => `<button class="side-bat" data-action="nav" data-view="batteries" title="${esc(p.name)} · ${esc(p.source)}">
      ${icon(KIND_ICON[p.kind] || 'Bluetooth', 14)}<span class="nm">${esc(p.name.replace(/ (Wireless|Gaming|Mouse|Keyboard).*$/i, ''))}</span>
      ${p.charging ? icon('Zap', 12) : ''}<span class="pc" style="color:${batteryColor(p.pct)}">${p.pct}%</span>
      <span class="mini-bat"><i style="width:${Math.min(100, p.pct)}%;background:${batteryColor(p.pct)}"></i></span>
    </button>`).join('');
}

const setCount = (id, value) => {
  $(id).textContent = value || value === 0 ? value : '';
};

export function renderSidebar() {
  const ready = !!store.state;
  const bats = peripherals();
  setCount('#count-outputs', ready ? devices('render').length : '');
  setCount('#count-inputs', ready ? devices('capture').length : '');
  setCount('#count-apps', ready ? playingSessions().length : '');
  setCount('#count-batteries', bats.length || '');
  setCount('#count-software', store.inventory ? installedSoftwareCount() : '');

  const known = bats.filter((p) => p.pct != null);
  const sideBatteries = $('#side-batteries');
  sideBatteries.innerHTML = batteryRows(known);
  sideBatteries.style.display = known.length ? '' : 'none';

  const showAdmin = ready && !store.state.admin;
  const status = $('#side-status');
  status.innerHTML = showAdmin ? `<button class="btn sm" data-action="admin" style="justify-content:center">${icon('Shield', 13)} Run as administrator</button>` : '';
  status.style.display = showAdmin ? '' : 'none';
}
