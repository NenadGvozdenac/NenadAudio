// Development aid: NENAD_SHOTS=<dir> saves a screenshot of every view and quits.
// Uses the renderer's window.__nenad debug hooks (src/renderer/js/main.js).
const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const VIEWS = ['overview', 'batteries', 'outputs', 'inputs', 'apps', 'software', 'equalizer', 'settings'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Two animation frames, with a timeout: Chromium pauses frames while the window is covered.
const NEXT_FRAME = 'Promise.race([new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))), new Promise((r) => setTimeout(r, 500))])';

async function captureViews(windowService, dir, { eqTest = false, eqEdit = null } = {}) {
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
  if (eqEdit) report.eqEdit = await editCurve(wc, run, shot, eqEdit);
  fs.writeFileSync(path.join(dir, 'report.json'), JSON.stringify(report, null, 2));
  app.quit();
}

// Drives the curve editor with real mouse input: drags point 1, widens it with the wheel and
// double-clicks to add a filter, then returns the config.txt that was written.
async function editCurve(wc, run, shot, configDir) {
  await run(`document.getElementById('live-pop').style.cssText = ''; window.__nenad.go('equalizer')`);
  await wait(1500);
  const at = async (sel) => run(`(() => { const r = document.querySelector('${sel}').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  const mouse = (type, x, y, extra = {}) => wc.sendInputEvent({ type, x, y, button: 'left', clickCount: 1, ...extra });
  const p = await at('.eq-point[data-id] circle:last-of-type');
  mouse('mouseMove', p.x, p.y);
  mouse('mouseDown', p.x, p.y);
  for (let i = 1; i <= 10; i++) {
    mouse('mouseMove', p.x + i * 12, p.y - i * 5);
    await wait(40);
  }
  mouse('mouseUp', p.x + 120, p.y - 50);
  await wait(300);
  wc.sendInputEvent({ type: 'mouseWheel', x: p.x + 120, y: p.y - 50, deltaX: 0, deltaY: 120, wheelTicksY: 1 });
  await wait(300);
  const empty = await run(`(() => { const r = document.getElementById('eq-svg').getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.62), y: Math.round(r.top + r.height * 0.2) }; })()`);
  mouse('mouseDown', empty.x, empty.y);
  mouse('mouseUp', empty.x, empty.y);
  mouse('mouseDown', empty.x, empty.y, { clickCount: 2 });
  mouse('mouseUp', empty.x, empty.y, { clickCount: 2 });
  await wait(1500);
  await run(NEXT_FRAME);
  await shot('equalizer-edited');
  const result = {
    status: await run(`document.getElementById('eq-status').innerText`),
    rows: await run(`document.querySelectorAll('#eq-rows tr[data-id]').length`),
    config: fs.readFileSync(path.join(configDir, 'config.txt'), 'utf8'),
  };
  // Ctrl+Z takes the added filter away again
  wc.sendInputEvent({ type: 'keyDown', keyCode: 'Z', modifiers: ['control'] });
  wc.sendInputEvent({ type: 'keyUp', keyCode: 'Z', modifiers: ['control'] });
  await wait(1000);
  result.rowsAfterUndo = await run(`document.querySelectorAll('#eq-rows tr[data-id]').length`);
  result.configAfterUndo = fs.readFileSync(path.join(configDir, 'config.txt'), 'utf8');
  return result;
}

module.exports = { captureViews };
