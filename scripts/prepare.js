// Prepares everything the app needs before running or packaging:
//  - compiles native/AudioHelper.cs with the csc.exe that ships with Windows (.NET Framework 4)
//  - copies the lucide icon bundle into renderer/vendor
//  - renders build/icon.png if it does not exist yet
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const rel = (...p) => path.join(root, ...p);

function newer(a, b) {
  if (!fs.existsSync(b)) return true;
  return fs.statSync(a).mtimeMs > fs.statSync(b).mtimeMs;
}

// 1. native helper
const src = rel('native', 'AudioHelper.cs');
const exe = rel('native', 'AudioHelper.exe');
if (newer(src, exe)) {
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  if (!fs.existsSync(csc)) throw new Error('csc.exe nije pronadjen: ' + csc);
  console.log('[prepare] kompajliram AudioHelper.exe');
  execFileSync(csc, ['/nologo', '/optimize+', '/platform:x64', '/target:exe', '/out:' + exe, '/r:System.Drawing.dll', src], { stdio: 'inherit' });
}

// 2. icons
const vendorDir = rel('renderer', 'vendor');
fs.mkdirSync(vendorDir, { recursive: true });
fs.copyFileSync(rel('node_modules', 'lucide', 'dist', 'umd', 'lucide.min.js'), path.join(vendorDir, 'lucide.min.js'));

// 3. app icon
const iconPng = rel('build', 'icon.png');
if (!fs.existsSync(iconPng)) {
  fs.mkdirSync(rel('build'), { recursive: true });
  console.log('[prepare] crtam build/icon.png');
  execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', rel('scripts', 'make-icon.ps1'), iconPng], { stdio: 'inherit' });
}
console.log('[prepare] gotovo');
