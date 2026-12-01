// Read access to the store, combined with the domain logic. Views use these instead of the raw store.
import { store } from '../core/store.js';
import { isOwnHelperSession, sessionName } from '../domain/audio.js';
import { apoChain, eqLoaded as eqLoadedFrom, eqVerifiedBy as eqVerifiedByFrom } from '../domain/apo.js';
import { buildPeripherals } from '../domain/peripherals.js';
import { detectSoftware } from '../domain/software-catalog.js';

// ---------------------------------------------------------------------- audio devices

export const allDevices = () => (store.state ? store.state.devices : []);
export const activeDevices = () => allDevices().filter((d) => d.state === 1);
export const devices = (flow, onlyActive = true) => allDevices().filter((d) => d.flow === flow && (!onlyActive || d.state === 1));
export const deviceByKey = (key) => allDevices().find((d) => d.key === key);
export const isDefault = (d, role = 'console') => !!store.state && store.state.defaults[`${d.flow}.${role}`] === d.id;
export const defaultDevice = (flow) => (store.state ? allDevices().find((d) => d.id === store.state.defaults[`${flow}.console`]) : null);

// ---------------------------------------------------------------------- sessions

export const sessions = () => (store.state ? store.state.sessions.filter((s) => !isOwnHelperSession(s)) : []);
export const sessionByKey = (key) => sessions().find((s) => s.key === key);
export const sessionsOn = (deviceKey) => sessions()
  .filter((s) => s.devKey === deviceKey)
  .sort((a, b) => (b.state === 1) - (a.state === 1) || sessionName(a).localeCompare(sessionName(b)));
export const playingSessions = () => sessions().filter((s) => s.state === 1 && !s.system);
export const iconFor = (path) => (path ? store.icons[path] : null);

// "d12" -> device 12, "s40" -> session 40 (keys used by meters and volume controls)
export const lookupByKey = (k) => (k[0] === 'd' ? deviceByKey(+k.slice(1)) : sessionByKey(+k.slice(1)));

// ---------------------------------------------------------------------- effects / Equalizer APO

export const eqLoaded = () => eqLoadedFrom(store.state, store.eqTest);
export const eqVerifiedBy = () => eqVerifiedByFrom(store.state, store.eqTest);
export const apoChainOf = (d) => apoChain(d, eqLoaded());

export function eqStatus() {
  const eq = store.state && store.state.eqapo;
  if (!eq) return null;
  const perDevice = allDevices()
    .filter((d) => eq.devices.includes(d.guid))
    .map((d) => {
      const mine = apoChainOf(d).filter((a) => a.cls === 'eq');
      return { d, registered: mine.length > 0, ignored: mine.length > 0 && mine.every((a) => a.ignored), slots: mine.map((a) => a.slot) };
    });
  return { eq, perDevice, loaded: eqLoaded() };
}

export function eqProgram() {
  const programs = (store.inventory && store.inventory.programs) || [];
  return programs.find((p) => /^Equalizer APO/i.test(p.n));
}

// ---------------------------------------------------------------------- software and peripherals

export const software = () => detectSoftware({
  inventory: store.inventory,
  runningProcs: store.state && store.state.procs,
  sessions: sessions(),
  activeDevices: activeDevices(),
});

export const installedSoftwareCount = () => software().filter((x) => x.installed).length + (store.state && store.state.eqapo ? 1 : 0);

export const peripherals = () => buildPeripherals({ ghub: store.ghub, batteries: store.batteries, phoneLink: store.phoneLink, estimates: store.estimates });
