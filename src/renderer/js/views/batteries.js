// Batteries: one card per wireless device; up to four fill the window as a 2 x 2 grid.
import { icon } from '../core/dom.js';
import { store } from '../core/store.js';
import { peripherals } from '../state/selectors.js';
import { batteryCard } from '../components/battery.js';

export const FIT_LIMIT = 4;

export function batteriesView() {
  const list = peripherals();
  const ghubMissing = !store.ghub || !store.ghub.connected;
  return `
    <div class="page-head">
      <div><h1>Batteries</h1><p>Battery level of your wireless mouse, keyboard and other devices</p></div>
      <div class="actions"><button class="btn" data-action="open" data-target="bluetooth">${icon('Bluetooth', 15)} Bluetooth settings</button></div>
    </div>
    ${ghubMissing ? `<div class="notice">${icon('Info', 16)}<div>Logitech G HUB is not running, so Logitech wireless devices cannot be read. Start G HUB to see their battery here.</div></div>` : ''}
    ${list.length ? `<div class="grid bats">${list.map(batteryCard).join('')}</div>` : '<div class="empty">No wireless devices with a battery found</div>'}`;
}
