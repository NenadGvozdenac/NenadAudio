// Development mode (npm run dev): reload the window when renderer files change,
// F12 toggles DevTools, Ctrl+R reloads. scripts/dev.js restarts the app for main-process changes.
const fs = require('fs');

function attach(windowService, rendererDir) {
  const wc = windowService.webContents;
  let timer = null;
  fs.watch(rendererDir, { recursive: true }, (_e, file) => {
    if (file && /vendor[\\/]/.test(file)) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      console.log(`[dev] ${file} changed, reloading window`);
      wc.reloadIgnoringCache();
    }, 150);
  });
  wc.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') {
      wc.toggleDevTools();
      event.preventDefault();
    } else if (input.control && input.key.toLowerCase() === 'r') {
      wc.reloadIgnoringCache();
      event.preventDefault();
    }
  });
}

module.exports = { attach };
