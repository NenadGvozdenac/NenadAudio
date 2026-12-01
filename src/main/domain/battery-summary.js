// Text for the tray tooltip: app name and one line per device with a known battery level.
// The phone's exact level from Phone Link replaces its coarse Bluetooth value, as on the Batteries page
// (src/renderer/js/domain/peripherals.js).
const shortName = (name) => name
  .replace(/ (Wireless|Gaming).*$/i, '')
  .replace(/\s+(Hands-Free( HF| AG)?|Wireless Controller)$/i, '');

const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function batteryTooltip(appName, ghubDevices, bluetoothDevices, phoneLink) {
  const lines = [appName];
  for (const d of ghubDevices || []) {
    if (typeof d.percentage === 'number' && (!d.state || d.state === 'ACTIVE')) lines.push(`${shortName(d.name)}: ${d.percentage}%`);
  }
  const exactPhone = phoneLink && phoneLink.connected ? phoneLink : null;
  let phoneShown = false;
  for (const d of bluetoothDevices || []) {
    const isPhone = exactPhone && norm(shortName(d.name)) === norm(exactPhone.name);
    phoneShown = phoneShown || isPhone;
    lines.push(`${shortName(d.name)}: ${isPhone ? exactPhone.battery : d.battery}%`);
  }
  if (exactPhone && !phoneShown) lines.push(`${exactPhone.name}: ${exactPhone.battery}%`);
  return lines.join('\n');
}

module.exports = { batteryTooltip };
