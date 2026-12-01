// Exact phone battery from Microsoft Phone Link.
// Over Bluetooth Windows only gets the phone battery through the Hands-Free profile, in six steps
// (0, 20, ... 100 %). Phone Link knows the exact level and writes the card it shows in the Windows 11
// Start menu to StartMenuCompanion.json; this service reads the phone name, connection state,
// battery level and charging state from that card and watches it for changes.
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');

const PACKAGE_DIR = path.join(process.env.LOCALAPPDATA || '', 'Packages', 'Microsoft.YourPhone_8wekyb3d8bbwe');
const CARD_DIR = path.join(PACKAGE_DIR, 'LocalState', 'StartMenu');
const CARD_FILE = path.join(CARD_DIR, 'StartMenuCompanion.json');
const DEBOUNCE_MS = 300;
const RETRY_MS = 60000;

// Every string in the card, with the key it was found under.
function strings(node, out = []) {
  if (Array.isArray(node)) node.forEach((v) => strings(v, out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (typeof v === 'string') out.push({ key: k, value: v });
      else strings(v, out);
    }
  }
  return out;
}

// -> { name, connected, battery, charging, updated } or null
function parseCard(card, mtimeMs) {
  const speak = typeof card.speak === 'string' ? card.speak : '';
  const name = speak.split(' - ')[0].trim();
  if (!name) return null;
  const texts = strings(card.body || []);
  const batteryText = texts.find((t) => /batter/i.test(t.value) && /\d{1,3}\s?%/.test(t.value))
    || texts.find((t) => t.key === 'text' && /^\d{1,3}\s?%$/.test(t.value.trim()));
  if (!batteryText) return null;
  const battery = Math.min(100, parseInt(batteryText.value.match(/(\d{1,3})\s?%/)[1], 10));
  return {
    name,
    connected: /connected/i.test(speak),
    battery,
    charging: texts.some((t) => (t.key === 'tooltip' || t.key === 'altText') && /charg/i.test(t.value)),
    updated: mtimeMs,
  };
}

class PhoneLinkService extends EventEmitter {
  constructor() {
    super();
    this.phone = null;
    this.watcher = null;
    this.timer = null;
    this.retry = null;
  }

  snapshot() {
    return this.phone;
  }

  start() {
    this.read();
    try {
      this.watcher = fs.watch(CARD_DIR, () => {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.read(), DEBOUNCE_MS);
      });
    } catch {
      // Phone Link not installed or never opened: check again later
      this.retry = setTimeout(() => this.start(), RETRY_MS);
    }
  }

  stop() {
    clearTimeout(this.timer);
    clearTimeout(this.retry);
    if (this.watcher) this.watcher.close();
    this.watcher = null;
  }

  read() {
    let phone = null;
    try {
      const raw = fs.readFileSync(CARD_FILE, 'utf8').replace(/^﻿/, '');
      phone = parseCard(JSON.parse(raw), fs.statSync(CARD_FILE).mtimeMs);
    } catch {
      phone = null; // missing, or caught while Phone Link was writing it
    }
    if (JSON.stringify(phone) === JSON.stringify(this.phone)) return;
    this.phone = phone;
    this.emit('change', phone);
  }
}

module.exports = { PhoneLinkService, parseCard };
