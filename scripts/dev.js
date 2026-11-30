// Development runner: npm run dev
//  - prepares assets (compiles the C# helper when native/src changed) and starts Electron
//  - restarts the app when main-process, preload, shared or helper sources change
//  - renderer files (src/renderer) are reloaded in place by src/main/dev/devtools.js, without a restart
//  - exits when you close the app window
const { spawn, execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const electron = require('electron');

const root = path.join(__dirname, '..');
const WATCH = ['src/main', 'src/preload', 'src/shared', 'native/src', 'scripts/prepare.js'];

let child = null;
let restarting = false;
let timer = null;

function prepare() {
  try {
    execFileSync(process.execPath, [path.join(__dirname, 'prepare.js')], { cwd: root, stdio: 'inherit' });
    return true;
  } catch {
    console.error('[dev] prepare failed, fix the error and save again');
    return false;
  }
}

function start() {
  child = spawn(electron, ['.'], { cwd: root, stdio: 'inherit', env: { ...process.env, NENAD_DEV: '1' } });
  child.on('exit', (code) => {
    child = null;
    if (!restarting) {
      console.log('[dev] app closed');
      process.exit(code || 0);
    }
  });
}

function restart(reason) {
  console.log(`[dev] ${reason} changed, restarting app`);
  restarting = true;
  const go = () => {
    restarting = false;
    if (prepare()) start();
  };
  if (child) {
    // give the old NenadHelper.exe a moment to exit so csc can overwrite it
    child.once('exit', () => setTimeout(go, 600));
    child.kill();
  } else {
    go();
  }
}

for (const rel of WATCH) {
  const full = path.join(root, rel);
  if (!fs.existsSync(full)) continue;
  fs.watch(full, { recursive: fs.statSync(full).isDirectory() }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => restart(rel), 300);
  });
}

process.on('SIGINT', () => {
  if (child) child.kill();
  process.exit(0);
});

console.log('[dev] starting Nenad Utility in development mode (F12 = DevTools, Ctrl+R = reload)');
if (prepare()) start();
