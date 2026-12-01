// Composition root: creates the services, connects their events and exposes what IPC needs.
const { app } = require('electron');
const config = require('./config');
const { event } = require('../shared/channels');
const { JsonStore } = require('./util/json-store');
const { SettingsService } = require('./services/settings');
const { NativeHelperService } = require('./services/native-helper');
const { GhubService } = require('./services/ghub');
const { PhoneLinkService } = require('./services/phone-link');
const { BatteryHistoryService } = require('./services/battery-history');
const { EqApoService } = require('./services/eqapo');
const { LauncherService } = require('./services/launcher');
const { StartupService } = require('./services/startup');
const { TrayService } = require('./services/tray');
const { WindowService } = require('./services/window');
const { UpdaterService } = require('./services/updater');
const { SettingsController } = require('./controllers/settings-controller');
const { batteryTooltip } = require('./domain/battery-summary');

function createApplication() {
  const lifecycle = {
    quitting: false,
    quit() {
      lifecycle.quitting = true;
      app.quit();
    },
  };

  const settings = new SettingsService(new JsonStore(config.paths.userFile('settings.json')));
  const history = new BatteryHistoryService(new JsonStore(config.paths.userFile('battery-history.json')));
  const helper = new NativeHelperService({ exePath: config.paths.helperExe(), inputMonitor: settings.get('inputMonitor') });
  const ghub = new GhubService();
  const phoneLink = new PhoneLinkService();
  const eqapo = new EqApoService({ backupDir: config.paths.userFile('eqapo-backups') });
  const startup = new StartupService({ app, settings });
  const window = new WindowService({
    title: config.DEV ? `${config.APP_NAME} (dev)` : config.APP_NAME,
    iconPath: config.paths.icon,
    preloadPath: config.paths.preload,
    indexPath: config.paths.rendererIndex,
    shouldHideOnClose: () => settings.get('tray') && !lifecycle.quitting,
  });
  const tray = new TrayService({
    iconPath: config.paths.icon,
    appName: config.APP_NAME,
    onOpen: () => window.show(),
    onQuit: () => lifecycle.quit(),
  });
  const launcher = new LauncherService({
    app,
    getEqApo: () => helper.state && helper.state.eqapo,
    eqBackupDir: eqapo.backupDir,
    getAppxPackages: () => (helper.inventory ? helper.inventory.appx : []),
    quit: () => lifecycle.quit(),
  });
  const updater = new UpdaterService({
    app,
    // the portable exe cannot replace itself; development builds have nothing to update
    enabled: app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE,
    beforeInstall: () => {
      lifecycle.quitting = true;
    },
  });
  const settingsController = new SettingsController({ app, settings, helper, tray, startup, window });

  const refreshTooltip = () => {
    tray.setTooltip(batteryTooltip(config.APP_NAME, ghub.snapshot().devices, helper.batteries && helper.batteries.devices, phoneLink.snapshot()));
  };

  // ------------------------------------------------------------------ events -> window
  helper.on('running', (running) => window.send(event.HELPER, { running }));
  helper.on('state', (state) => {
    window.send(event.STATE, state);
    eqapo.setConfigDir(config.EQAPO_CONFIG_DIR || (state.eqapo && state.eqapo.configPath));
  });
  helper.on('meters', (m) => window.send(event.METERS, m));
  helper.on('icon', (m) => window.send(event.ICON, m));
  helper.on('inventory', (inv) => window.send(event.INVENTORY, inv));
  helper.on('eqtest', (result) => window.send(event.EQ_TEST_RESULT, result));
  helper.on('batteries', (bt) => {
    for (const d of bt.devices || []) history.record('b:' + d.id, d.battery, !!d.charging);
    window.send(event.BLUETOOTH, bt);
    window.send(event.ESTIMATES, history.estimates());
    refreshTooltip();
  });
  ghub.on('change', (snapshot) => {
    window.send(event.GHUB, snapshot);
    refreshTooltip();
  });
  phoneLink.on('change', (phone) => {
    // exact level, so time-left estimates for the phone learn from it rather than the coarse Bluetooth value
    if (phone && phone.connected) history.record('pl:' + phone.name, phone.battery, phone.charging);
    window.send(event.PHONE_LINK, phone);
    window.send(event.ESTIMATES, history.estimates());
    refreshTooltip();
  });
  eqapo.on('change', (cfg) => window.send(event.EQ_CHANGED, cfg));
  updater.on('status', (status) => {
    window.send(event.UPDATE_STATUS, status);
    // nobody is looking: install right away. With the window open the renderer counts down first.
    if (status.state === 'ready' && !window.isVisible()) updater.install();
  });

  return {
    lifecycle,
    helper,
    eqapo,
    launcher,
    window,
    settingsController,
    updater,

    // Everything a freshly loaded window needs to render at once.
    snapshot() {
      return {
        state: helper.state,
        inventory: helper.inventory,
        icons: helper.icons,
        helperRunning: helper.running,
        batteries: helper.batteries,
        ghub: ghub.snapshot(),
        phoneLink: phoneLink.snapshot(),
        update: updater.snapshot(),
        estimates: history.estimates(),
        settings: settingsController.view(),
      };
    },

    start() {
      helper.start();
      ghub.start();
      phoneLink.start();
      window.create({ startHidden: startup.launchedHidden() && settings.get('tray') });
      tray.setEnabled(settings.get('tray'));
      refreshTooltip();
      updater.start();
    },

    stop() {
      lifecycle.quitting = true;
      helper.stop();
      ghub.stop();
      phoneLink.stop();
      updater.stop();
      eqapo.dispose();
      tray.dispose();
      history.flush();
    },
  };
}

module.exports = { createApplication };
