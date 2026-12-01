// Wireless peripherals with a battery: Logitech (G HUB), Bluetooth devices and DualSense controllers.

export function peripheralKind(name, type) {
  const s = `${type || ''} ${name || ''}`.toLowerCase();
  if (/mouse|mice|g50|g30|g70|mx master|mx anywhere/.test(s)) return 'mouse';
  if (/keyboard|keychron|k\d+ |kbd/.test(s)) return 'keyboard';
  if (/headset|headphone|buds|airpods|wh-|wf-|earbud/.test(s)) return 'headset';
  if (/controller|gamepad|dualsense|xbox/.test(s)) return 'controller';
  if (/phone|galaxy|iphone|pixel|hands-free/.test(s)) return 'phone';
  return 'device';
}

export const KIND_ICON = { mouse: 'Mouse', keyboard: 'Keyboard', headset: 'Headphones', controller: 'Gamepad2', phone: 'Smartphone', device: 'Bluetooth' };
export const KIND_LABEL = { mouse: 'Mouse', keyboard: 'Keyboard', phone: 'Phone', headset: 'Headset', controller: 'Controller', device: 'Device' };

// Bluetooth profile nodes carry suffixes such as "Hands-Free HF" or "Avrcp Transport".
const cleanBluetoothName = (n) => n.replace(/\s+(Hands-Free( HF| AG)?|Avrcp Transport|Stereo)$/i, '').trim();

export const shortDeviceName = (n) => n.replace(/ (Wireless|Gaming).*$/i, '');

// A Phone Link reading older than this may no longer match the phone.
export const PHONE_LINK_STALE_MS = 10 * 60000;
export const isPhoneLinkStale = (p, now = Date.now()) => p.phoneLinkAt != null && now - p.phoneLinkAt > PHONE_LINK_STALE_MS;

export function batteryColor(pct) {
  if (pct == null) return '#5f6779';
  if (pct <= 15) return '#f87171';
  if (pct <= 35) return '#fbbf24';
  return '#34d399';
}

const KEYCHRON_LINK_NOTE = 'Keychron keyboards with stock firmware do not report their battery through the Link receiver, only over Bluetooth. Switch the keyboard to Bluetooth mode and the level will show up here automatically.';

// Time left learned from the discharge history (main process), or still learning.
function estimateFor(estimates, key) {
  const e = estimates && estimates[key];
  if (e && e.hours != null) return { hours: e.hours, basisHours: e.basisHours };
  return { learning: true };
}

// "Nenad's Galaxy S25 Ultra" and "nenads galaxy s25 ultra" are the same device.
const sameDevice = (a, b) => {
  const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return !!a && !!b && norm(a) === norm(b);
};

// Over Bluetooth Windows only knows the phone battery in 20 % steps (Hands-Free profile).
// When Microsoft Phone Link reports the same phone, its exact level replaces the coarse one.
function applyPhoneLink(list, phoneLink, estimates) {
  if (!phoneLink || !phoneLink.connected) return;
  const exact = {
    pct: phoneLink.battery,
    charging: phoneLink.charging,
    full: phoneLink.charging && phoneLink.battery >= 100,
    phoneLinkAt: phoneLink.updated, // Phone Link only refreshes the value while it is open
    ...estimateFor(estimates, 'pl:' + phoneLink.name),
  };
  const phone = list.find((p) => sameDevice(p.name, phoneLink.name));
  if (phone) Object.assign(phone, exact, { source: `${phone.source} · Phone Link` });
  else list.push({ key: 'pl:' + phoneLink.name, name: phoneLink.name, kind: 'phone', source: 'Phone Link', ...exact });
}

// All connected peripherals with a known (or knowingly unknown) battery level.
export function buildPeripherals({ ghub, batteries, phoneLink, estimates }) {
  const list = [];
  for (const d of (ghub && ghub.devices) || []) {
    if (!d.hasBattery) continue;
    if (d.state && d.state !== 'ACTIVE') continue; // turned off or out of range
    list.push({
      key: 'g:' + d.id, name: d.name, kind: peripheralKind(d.name, d.type), pct: d.percentage,
      charging: d.charging, full: d.fullyCharged, critical: d.critical, hours: d.hoursLeft,
      source: d.connection === 'WIRED' ? 'USB' : '2.4 GHz',
    });
  }
  for (const d of (batteries && batteries.devices) || []) {
    list.push({
      key: 'b:' + d.id, name: cleanBluetoothName(d.name), kind: peripheralKind(d.name), pct: d.battery,
      charging: !!d.charging, full: !!d.full, source: d.via === 'usb' ? 'USB' : 'Bluetooth',
      ...estimateFor(estimates, 'b:' + d.id),
    });
  }
  applyPhoneLink(list, phoneLink, estimates);
  if (batteries && batteries.keychronLink && !list.some((p) => /keychron/i.test(p.name))) {
    list.push({ key: 'keychron-link', name: 'Keychron keyboard', kind: 'keyboard', pct: null, source: 'Keychron Link (2.4 GHz)', note: KEYCHRON_LINK_NOTE });
  }
  return list;
}
