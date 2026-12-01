// Paths and environment flags for the main process.
const path = require('path');
const { app } = require('electron');

const ROOT = path.join(__dirname, '..', '..');

module.exports = Object.freeze({
  APP_NAME: 'Nenad Utility',
  // npm run dev: renderer live reload, DevTools, separate profile
  DEV: !!process.env.NENAD_DEV,
  // development aid: save a screenshot of every view into this folder and quit
  SHOTS_DIR: process.env.NENAD_SHOTS || null,
  SHOTS_EQTEST: !!process.env.NENAD_SHOTS_EQTEST,
  // with NENAD_EQAPO_CONFIG: also drags a point of the curve editor and records the result
  SHOTS_EQEDIT: !!process.env.NENAD_SHOTS_EQEDIT,
  // development aid: read and write this Equalizer APO config folder instead of the installed one
  EQAPO_CONFIG_DIR: process.env.NENAD_EQAPO_CONFIG || null,

  paths: Object.freeze({
    root: ROOT,
    renderer: path.join(ROOT, 'src', 'renderer'),
    rendererIndex: path.join(ROOT, 'src', 'renderer', 'index.html'),
    preload: path.join(ROOT, 'src', 'preload', 'index.js'),
    icon: path.join(ROOT, 'build', 'icon.png'),
    helperExe: () => (app.isPackaged
      ? path.join(process.resourcesPath, 'NenadHelper.exe')
      : path.join(ROOT, 'native', 'bin', 'NenadHelper.exe')),
    userFile: (name) => path.join(app.getPath('userData'), name),
  }),
});
