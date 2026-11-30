// Runs NenadHelper.exe (native/src) and turns its JSON-lines protocol into events and typed commands.
// The helper owns all Windows audio and device access; this service is the only place that knows
// its message names and command syntax.
const { EventEmitter } = require('events');
const { spawn } = require('child_process');
const readline = require('readline');

// helper message type -> event name
const EVENTS = Object.freeze({
  state: 'state',
  m: 'meters',
  icon: 'icon',
  inv: 'inventory',
  bt: 'batteries',
  eqtest: 'eqtest',
});

const ROLES = new Set(['all', 'console', 'comm']);
const DEVICE_ID = /^\{[0-9.]+\}\.\{[0-9a-fA-F-]+\}$/;
const RESTART_DELAY_MS = 1500;

const toKey = (v) => (Number.isInteger(+v) && +v >= 0 ? +v : null);
const toLevel = (v) => Math.min(1, Math.max(0, Number(v) || 0));

class NativeHelperService extends EventEmitter {
  constructor({ exePath, inputMonitor }) {
    super();
    this.exePath = exePath;
    this.inputMonitor = !!inputMonitor;
    this.proc = null;
    this.stopped = false;
    // latest values, so a newly loaded window can be filled at once
    this.state = null;
    this.inventory = null;
    this.batteries = null;
    this.icons = {};
  }

  get running() {
    return !!this.proc;
  }

  start() {
    this.stopped = false;
    const args = this.inputMonitor ? [] : ['--no-input-monitor'];
    const proc = spawn(this.exePath, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc = proc;
    this.emit('running', true);

    readline.createInterface({ input: proc.stdout }).on('line', (line) => this.handleLine(line));
    proc.stderr.on('data', (d) => console.warn('[helper stderr]', d.toString()));
    proc.on('error', (err) => console.error('helper failed to start', err));
    proc.on('exit', () => {
      this.proc = null;
      this.emit('running', false);
      if (!this.stopped) setTimeout(() => this.start(), RESTART_DELAY_MS);
    });
  }

  stop() {
    this.stopped = true;
    if (this.proc) this.proc.kill();
  }

  handleLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.t === 'error') {
      console.warn('[helper]', msg.msg);
      return;
    }
    const event = EVENTS[msg.t];
    if (!event) return;
    if (event === 'state') this.state = msg;
    else if (event === 'inventory') this.inventory = msg;
    else if (event === 'batteries') this.batteries = msg;
    else if (event === 'icon') this.icons[msg.path] = msg.png;
    this.emit(event, msg);
  }

  // ------------------------------------------------------------------ commands

  // role: 'all' | 'console' | 'comm'
  setDefaultDevice(role, deviceId) {
    if (!ROLES.has(role) || !DEVICE_ID.test(deviceId)) return;
    this.send(`default ${role} ${deviceId}`);
  }

  // target: 'device' | 'session'
  setVolume(target, key, level) {
    const k = toKey(key);
    if (k == null) return;
    this.send(`${target === 'session' ? 'svol' : 'vol'} ${k} ${toLevel(level).toFixed(3)}`);
  }

  setMute(target, key, muted) {
    const k = toKey(key);
    if (k == null) return;
    this.send(`${target === 'session' ? 'smute' : 'mute'} ${k} ${muted ? 1 : 0}`);
  }

  setInputMonitor(on) {
    this.inputMonitor = !!on;
    this.send(`inputmon ${on ? 1 : 0}`);
  }

  runEqTest(deviceKey, f1, f2) {
    const k = toKey(deviceKey);
    const a = Math.round(Number(f1));
    const b = Math.round(Number(f2));
    if (k == null || !(a > 0 && a < 24000) || !(b > 0 && b < 24000)) return;
    this.send(`eqtest ${k} ${a} ${b}`);
  }

  send(line) {
    if (this.proc && this.proc.stdin.writable) this.proc.stdin.write(line + '\n');
  }
}

module.exports = { NativeHelperService };
