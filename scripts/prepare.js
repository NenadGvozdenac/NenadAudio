// Prepares everything the app needs before running or packaging:
//  - compiles native/src/**/*.cs into native/bin/NenadHelper.exe with the csc.exe that ships
//    with Windows (.NET Framework 4), when any source file is newer than the exe
//  - copies the lucide icon bundle into src/renderer/vendor
//  - renders build/icon.png if it does not exist yet
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const rel = (...p) => path.join(root, ...p);

function listFiles(dir, ext) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return listFiles(full, ext);
    return e.name.endsWith(ext) ? [full] : [];
  });
}

function buildHelper() {
  const sources = listFiles(rel('native', 'src'), '.cs');
  const exe = rel('native', 'bin', 'NenadHelper.exe');
  const newest = Math.max(...sources.map((f) => fs.statSync(f).mtimeMs));
  if (fs.existsSync(exe) && fs.statSync(exe).mtimeMs >= newest) return;

  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!fs.existsSync(csc)) throw new Error('csc.exe not found: ' + csc);
  fs.mkdirSync(path.dirname(exe), { recursive: true });
  console.log(`[prepare] compiling NenadHelper.exe (${sources.length} files)`);
  execFileSync(csc, ['/nologo', '/optimize+', '/platform:x64', '/target:exe', '/out:' + exe, '/r:System.Drawing.dll', ...sources], { stdio: 'inherit' });
}

function copyIcons() {
  const vendorDir = rel('src', 'renderer', 'vendor');
  fs.mkdirSync(vendorDir, { recursive: true });
  fs.copyFileSync(rel('node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js'), path.join(vendorDir, 'lucide.min.js'));
}

function drawAppIcon() {
  const iconPng = rel('build', 'icon.png');
  if (fs.existsSync(iconPng)) return;
  fs.mkdirSync(rel('build'), { recursive: true });
  console.log('[prepare] drawing build/icon.png');
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', rel('scripts', 'make-icon.ps1'), iconPng], { stdio: 'inherit' });
}

buildHelper();
copyIcons();
drawAppIcon();
console.log('[prepare] done');
