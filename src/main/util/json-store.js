// A JSON file in the user profile, with optional debounced writes.
const fs = require('fs');
const path = require('path');

class JsonStore {
  constructor(file) {
    this.file = file;
    this.timer = null;
    this.pending = null;
  }

  read(fallback) {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return fallback;
    }
  }

  write(data) {
    clearTimeout(this.timer);
    this.timer = null;
    this.pending = null;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(data, null, 2));
    } catch (err) {
      console.warn(`could not write ${this.file}`, err);
    }
  }

  // Coalesces frequent updates into one write after `delayMs`.
  writeSoon(data, delayMs) {
    this.pending = data;
    if (this.timer) return;
    this.timer = setTimeout(() => this.write(this.pending), delayMs);
  }

  // Writes a pending debounced update immediately (on quit).
  flush() {
    if (this.pending) this.write(this.pending);
  }
}

module.exports = { JsonStore };
