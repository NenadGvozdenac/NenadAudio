// Learns how fast each device's battery drains, to estimate the time left.
// Only Logitech G HUB reports time left itself; for other devices the service keeps (time, percent)
// samples of the current discharge session, persisted so estimates survive restarts, and fits a line.
const MIN_SPAN_H = 0.5; // at least 30 minutes of data
const MIN_DROP = 2; // and at least a 2 % drop
const HEARTBEAT_MS = 10 * 60000; // keep a sample at least every 10 minutes
const KEEP_MS = 7 * 24 * 3600000;
const MAX_SAMPLES = 500;
const SAVE_DELAY_MS = 60000;

class BatteryHistoryService {
  constructor(store) {
    this.store = store;
    this.history = store.read({});
  }

  record(key, pct, charging) {
    if (typeof pct !== 'number') return;
    const now = Date.now();
    const h = this.history[key];
    const last = h && h.samples[h.samples.length - 1];
    // a charge (or a higher reading than before) starts a new discharge session
    if (!h || charging || (last && pct > last.p + 1)) {
      this.history[key] = { samples: charging ? [] : [{ t: now, p: pct }] };
      this.save();
      return;
    }
    if (!last || last.p !== pct || now - last.t > HEARTBEAT_MS) {
      h.samples.push({ t: now, p: pct });
      h.samples = h.samples.filter((s) => s.t >= now - KEEP_MS).slice(-MAX_SAMPLES);
      this.save();
    }
  }

  // { key: { hours, basisHours } } with enough data, { key: { learning: true } } otherwise
  estimates() {
    const out = {};
    for (const [key, h] of Object.entries(this.history)) {
      if (h.samples && h.samples.length) out[key] = estimate(h.samples);
    }
    return out;
  }

  save() {
    this.store.writeSoon(this.history, SAVE_DELAY_MS);
  }

  flush() {
    this.store.flush();
  }
}

function estimate(s) {
  const span = (s[s.length - 1].t - s[0].t) / 3600000;
  const drop = s[0].p - s[s.length - 1].p;
  if (s.length < 2 || span < MIN_SPAN_H || drop < MIN_DROP) return { learning: true };
  const slope = leastSquaresSlope(s.map((x) => (x.t - s[0].t) / 3600000), s.map((x) => x.p)); // % per hour
  if (slope >= -0.01) return { learning: true };
  return { hours: s[s.length - 1].p / -slope, basisHours: span };
}

function leastSquaresSlope(xs, ys) {
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  return den ? num / den : 0;
}

module.exports = { BatteryHistoryService };
