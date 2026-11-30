// Text for the tray tooltip: app name and one line per device with a known battery level.
const shortName = (name) => name
  .replace(/ (Wireless|Gaming).*$/i, '')
  .replace(/\s+(Hands-Free( HF| AG)?|Wireless Controller)$/i, '');

function batteryTooltip(appName, ghubDevices, bluetoothDevices) {
  const lines = [appName];
  for (const d of ghubDevices || []) {
    if (typeof d.percentage === 'number' && (!d.state || d.state === 'ACTIVE')) lines.push(`${shortName(d.name)}: ${d.percentage}%`);
  }
  for (const d of bluetoothDevices || []) lines.push(`${shortName(d.name)}: ${d.battery}%`);
  return lines.join('\n');
}

module.exports = { batteryTooltip };
