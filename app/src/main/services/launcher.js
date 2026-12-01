// Opens Windows settings pages and other apps, and restarts the app with administrator rights.
const fs = require('fs');
const path = require('path');
const { shell } = require('electron');
const { spawn, execFile } = require('child_process');

const SETTINGS_PAGES = Object.freeze({
  'sound-settings': 'ms-settings:sound',
  bluetooth: 'ms-settings:bluetooth',
  'volume-mixer': 'ms-settings:apps-volume',
});

const REALTEK_PACKAGE = 'RealtekSemiconductorCorp.RealtekAudioControl';
const PHONE_LINK_APP = 'shell:AppsFolder\\Microsoft.YourPhone_8wekyb3d8bbwe!App';

function detached(cmd, args) {
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
  return true;
}

class LauncherService {
  /**
   * @param {object} deps
   * @param {() => object|null} deps.getEqApo       Equalizer APO paths from the helper state
   * @param {() => string[]} deps.getAppxPackages   installed Store package full names
   * @param {string} deps.eqBackupDir              copies of config.txt made by the curve editor
   * @param {() => void} deps.quit                  quits the app after relaunching
   */
  constructor({ app, getEqApo, getAppxPackages, eqBackupDir, quit }) {
    this.app = app;
    this.eqBackupDir = eqBackupDir;
    this.getEqApo = getEqApo;
    this.getAppxPackages = getAppxPackages;
    this.quit = quit;
  }

  // Returns true when something was opened.
  open(target) {
    if (SETTINGS_PAGES[target]) {
      shell.openExternal(SETTINGS_PAGES[target]);
      return true;
    }
    switch (target) {
      case 'mmsys':
        return detached('control.exe', ['mmsys.cpl']);
      case 'mmsys-rec':
        return detached('rundll32.exe', ['shell32.dll,Control_RunDLL', 'mmsys.cpl,,1']);
      case 'eq-editor':
        return this.openEqApoTool('Editor.exe');
      case 'eq-configurator':
        return this.openEqApoTool('DeviceSelector.exe');
      case 'eq-folder': {
        const eq = this.getEqApo();
        if (!eq || !eq.configPath) return false;
        shell.openPath(eq.configPath);
        return true;
      }
      case 'eq-backups':
        fs.mkdirSync(this.eqBackupDir, { recursive: true });
        shell.openPath(this.eqBackupDir);
        return true;
      case 'phone-link':
        // opening Phone Link makes it sync the phone, which refreshes the battery level we read
        return detached('explorer.exe', [PHONE_LINK_APP]);
      case 'realtek': {
        const family = this.packageFamily(REALTEK_PACKAGE);
        return family ? detached('explorer.exe', [`shell:AppsFolder\\${family}!App`]) : false;
      }
      default:
        return false;
    }
  }

  openEqApoTool(exeName) {
    const eq = this.getEqApo();
    if (!eq || !eq.installPath) return false;
    const exe = path.join(eq.installPath, exeName);
    if (!fs.existsSync(exe)) return false;
    shell.openPath(exe);
    return true;
  }

  // "Name_1.2.3.0_x64__publisherid" -> "Name_publisherid"
  packageFamily(prefix) {
    const full = (this.getAppxPackages() || []).find((n) => n.toLowerCase().startsWith(prefix.toLowerCase() + '_'));
    if (!full) return null;
    const parts = full.split('_');
    return `${parts[0]}_${parts[parts.length - 1]}`;
  }

  // The elevated copy would find this instance's single-instance lock and exit at once, so the lock
  // is released first and taken back if the UAC prompt is declined.
  relaunchAsAdmin() {
    return new Promise((resolve) => {
      const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
      const args = this.app.isPackaged ? '' : ` -ArgumentList '"${this.app.getAppPath()}"'`;
      this.app.releaseSingleInstanceLock();
      execFile('powershell.exe', ['-NoProfile', '-Command', `Start-Process -FilePath '${exe}' -Verb RunAs${args}`], (err) => {
        if (err) {
          // UAC prompt declined: keep running as before
          this.app.requestSingleInstanceLock();
          return resolve(false);
        }
        resolve(true);
        this.quit();
      });
    });
  }
}

module.exports = { LauncherService };
