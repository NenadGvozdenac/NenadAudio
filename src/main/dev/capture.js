// Development aid: NENAD_SHOTS=<dir> saves a screenshot of every view and quits.
// Uses the renderer's window.__nenad debug hooks (src/renderer/js/main.js).
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const VIEWS = ['overview', 'batteries', 'outputs', 'inputs', 'apps', 'software', 'settings'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Two animation frames, with a timeout: Chromium pauses frames while the window is covered.
const NEXT_FRAME = 'Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 500))])';

async function captureViews(windowService, dir, { eqTest = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const wc = windowService.webContents;
  const run = (js) => wc.executeJavaScript(js);
  const shot = async (name) => fs.writeFileSync(path.join(dir, `${name}.png`), (await wc.capturePage()).toPNG());

  // what each page rendered, independent of screenshots (a covered window may not repaint)
  const report = { views: {} };

  await new Promise((r) => wc.once('did-finish-load', r));
  // keep the window on top: Chromium does not repaint a covered window, so captures would be stale
  windowService.win.setAlwaysOnTop(true, 'screen-saver');
  windowService.show();
  await wait(5000);
  for (const view of VIEWS) {
    await run(`window.__nenad.go('${view}')`);
    await wait(2500);
    await run(NEXT_FRAME);
    report.views[view] = await run(`({
      title: document.querySelector('#view h1')?.textContent,
      cards: document.querySelectorAll('#view .card').length,
      batteries: [...document.querySelectorAll('#view .bat-card')].map((c) => c.innerText.split('\\n').map((s) => s.trim()).filter(Boolean).join(' | ')),
    })`);
    await shot(view);
    const height = await run(`document.getElementById('view').scrollHeight`);
    if (height > 900) {
      await run(`document.getElementById('view').scrollTop = 99999`);
      await wait(600);
      await shot(`${view}-bottom`);
    }
  }
  // the hover list of the "Live" pill, forced open
  await run(`window.__nenad.go('overview'); document.getElementById('live-pop').style.cssText = 'opacity:1;transform:none'`);
  await wait(1500);
  await shot('live-popover');
  if (eqTest) {
    await run(`window.__nenad.go('software'); window.__nenad.runEqTestOnActiveOutput()`);
    await wait(5000);
    await shot('eqtest');
    report.eqTest = await run('window.__nenad.store.eqTest');
  }
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
  app.quit();
}

module.exports = { captureViews };
