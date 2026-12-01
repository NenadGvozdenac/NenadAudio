// Logitech G HUB client. G HUB runs a local websocket (ws://localhost:9010) that its own UI uses;
// the battery state of Logitech wireless devices is read from there. Nothing is changed on the devices.
const { EventEmitter } = require('events');

const URL = 'ws://localhost:9010';
const RECONNECT_MS = 15000;
const POLL_MS = 60000;

class GhubService extends EventEmitter {
  constructor() {
    super();
    this.socket = null;
    this.connected = false;
    this.devices = {};
    this.pollTimer = null;
    this.stopped = false;
  }

  snapshot() {
    return { connected: this.connected, devices: Object.values(this.devices) };
  }

  start() {
    this.stopped = false;
    let ws;
    try {
      ws = new WebSocket(URL, { protocols: ['json'], headers: { Origin: 'file://' } });
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = ws;
    ws.onopen = () => this.onOpen();
    ws.onmessage = (e) => this.onMessage(e.data);
    ws.onerror = () => {};
    ws.onclose = () => this.onClose();
  }

  stop() {
    this.stopped = true;
    clearInterval(this.pollTimer);
    if (this.socket) this.socket.close();
  }

  onOpen() {
    this.connected = true;
    this.request('SUBSCRIBE', '/battery/state/changed');
    this.request('SUBSCRIBE', '/devices/state/changed');
    this.refresh();
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(() => this.refresh(), POLL_MS);
    this.publish();
  }

  onClose() {
    this.connected = false;
    this.socket = null;
    clearInterval(this.pollTimer);
    this.publish();
    this.scheduleReconnect();
  }

  scheduleReconnect() {
    if (!this.stopped) setTimeout(() => this.start(), RECONNECT_MS);
  }

  onMessage(data) {
    let m;
    try {
      m = JSON.parse(data);
    } catch {
      return;
    }
    const payload = m.payload || {};
    if (m.path === '/devices/list') this.updateDevices(payload.deviceInfos || []);
    else if (m.path === '/devices/state/changed') this.refresh();
    else if (/^\/battery\//.test(m.path) && payload.deviceId) this.updateBattery(payload);
  }

  updateDevices(infos) {
    const ids = new Set();
    for (const d of infos) {
      ids.add(d.id);
      this.devices[d.id] = {
        ...this.devices[d.id],
        id: d.id,
        name: d.extendedDisplayName || d.displayName || d.id,
        type: d.deviceType || '',
        state: d.state || '', // 'ACTIVE' while connected
        connection: d.connectionType || '', // 'WIRELESS' | 'WIRED'
        hasBattery: !!(d.capabilities && d.capabilities.hasBatteryStatus),
      };
      if (this.devices[d.id].hasBattery) this.request('GET', `/battery/${d.id}/state`);
    }
    for (const id of Object.keys(this.devices)) if (!ids.has(id)) delete this.devices[id];
    this.publish();
  }

  updateBattery(p) {
    const d = this.devices[p.deviceId] || { id: p.deviceId, name: p.deviceId, hasBattery: true };
    this.devices[p.deviceId] = {
      ...d,
      percentage: p.percentage,
      charging: !!p.charging,
      fullyCharged: !!p.fullyCharged,
      critical: !!p.criticalLevel,
      hoursLeft: typeof p.mileage === 'number' ? p.mileage : null,
      updated: Date.now(),
    };
    this.publish();
  }

  refresh() {
    this.request('GET', '/devices/list');
  }

  request(verb, path) {
    if (this.socket && this.socket.readyState === 1) this.socket.send(JSON.stringify({ msgId: '', verb, path }));
  }

  publish() {
    this.emit('change', this.snapshot());
  }
}

module.exports = { GhubService };
