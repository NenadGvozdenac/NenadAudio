// Equalizer APO configuration: parses config.txt (and its includes), watches it for changes and
// writes the curve editor's changes back. Equalizer APO reloads config.txt by itself when it changes.
const { EventEmitter } = require('events');
const fs = require('fs');
const path = require('path');
const { readEqApoConfig } = require('../eqapo/parser');
const { buildConfig, readOnlyReason, EqConfigError } = require('../eqapo/writer');

const DEBOUNCE_MS = 250;
const KEEP_BACKUPS = 20;

const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

class EqApoService extends EventEmitter {
  /** @param {{ backupDir: string }} options  where config.txt is copied before the first change */
  constructor({ backupDir }) {
    super();
    this.backupDir = backupDir;
    this.backedUp = false;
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
    const eq = readEqApoConfig(this.dir);
    const top = eq.files[0];
    eq.readOnly = top ? readOnlyReason(top.text) : null;
    return eq;
  }

  /**
   * Replaces the preamp and filters in config.txt.
   * @param {{ preamp: number, filters: object[] }} edit
   * @returns {{ ok: true, text: string } | { ok: false, error: string }}
   */
  write(edit) {
    if (!this.dir) return { ok: false, error: 'Equalizer APO is not installed.' };
    const file = path.join(this.dir, 'config.txt');
    try {
      let text = '';
      try {
        text = fs.readFileSync(file, 'utf8');
      } catch (err) {
        if (err.code !== 'ENOENT') throw err;
      }
      const next = buildConfig(text, edit);
      if (next !== text) {
        this.backup(text);
        fs.writeFileSync(file, next, 'utf8');
      }
      return { ok: true, text: next };
    } catch (err) {
      if (err instanceof EqConfigError) return { ok: false, error: err.message };
      if (err.code === 'EPERM' || err.code === 'EACCES') {
        return { ok: false, error: 'Windows does not allow this app to change config.txt. Restart it as administrator to edit the curve.' };
      }
      return { ok: false, error: `Cannot save config.txt: ${err.message}` };
    }
  }

  // Copies config.txt once per app run, before the editor first changes it; keeps the newest copies.
  backup(text) {
    if (this.backedUp || !text) return;
    try {
      fs.mkdirSync(this.backupDir, { recursive: true });
      fs.writeFileSync(path.join(this.backupDir, `config-${stamp()}.txt`), text, 'utf8');
      const old = fs.readdirSync(this.backupDir).filter((n) => /^config-.*\.txt$/.test(n)).sort().slice(0, -KEEP_BACKUPS);
      for (const name of old) fs.rmSync(path.join(this.backupDir, name), { force: true });
      this.backedUp = true;
    } catch (err) {
      console.warn('cannot back up config.txt', err);
    }
  }

  dispose() {
    clearTimeout(this.timer);
    if (this.watcher) this.watcher.close();
    this.watcher = null;
  }
}

module.exports = { EqApoService };
