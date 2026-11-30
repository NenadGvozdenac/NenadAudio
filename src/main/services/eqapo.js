// Equalizer APO configuration: parses config.txt (and its includes) and watches it for changes.
const { EventEmitter } = require('events');
const fs = require('fs');
const { readEqApoConfig } = require('../eqapo/parser');

const DEBOUNCE_MS = 250;

class EqApoService extends EventEmitter {
  constructor() {
    super();
    this.dir = null;
    this.watcher = null;
    this.timer = null;
  }

  // Called with the config folder Equalizer APO reports in the registry.
  setConfigDir(dir) {
    if (!dir || dir === this.dir) return;
    this.dispose();
    this.dir = dir;
    try {
      this.watcher = fs.watch(dir, { recursive: true }, () => {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.emit('change', this.read()), DEBOUNCE_MS);
      });
    } catch (err) {
      console.warn('cannot watch the Equalizer APO config folder', err);
    }
  }

  read() {
    return readEqApoConfig(this.dir);
  }

  dispose() {
    clearTimeout(this.timer);
    if (this.watcher) this.watcher.close();
    this.watcher = null;
  }
}

module.exports = { EqApoService };
