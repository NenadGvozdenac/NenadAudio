// The Equalizer APO tone test: which tones to play and how to read the measurement.
import { eqResponse } from './eq-math.js';

const MIN_EXPECTED_DB = 6; // a flatter curve cannot be told apart from no EQ
const MIN_SNR_DB = 10;
const TOLERANCE_DB = 2;

// The frequencies where the EQ curve is highest and lowest give the largest expected difference.
// Returns null when there is nothing to test, { flat: true } when the curve is too flat.
export function planEqTest(eq) {
  if (!eq || !eq.filters.length) return null;
  const r = eqResponse(eq, 400).filter((p) => p.f >= 60 && p.f <= 12000);
  const hi = r.reduce((a, b) => (b.db > a.db ? b : a));
  const lo = r.reduce((a, b) => (b.db < a.db ? b : a));
  const plan = { f1: Math.round(hi.f), e1: hi.db, f2: Math.round(lo.f), e2: lo.db, expected: hi.db - lo.db };
  return plan.expected < MIN_EXPECTED_DB ? { ...plan, flat: true } : plan;
}

// Combines the plan with the helper's measurement into a verdict:
// active | inactive | noisy | unclear | error
export function judgeEqTest(test, result) {
  const t = { ...test, running: false };
  if (result.error) return { ...t, verdict: 'error', error: result.error };
  Object.assign(t, result);
  t.measured = result.l1 - result.l2;
  const snr = Math.min(result.l1 - result.b1, result.l2 - result.b2);
  if (snr < MIN_SNR_DB) t.verdict = 'noisy';
  else if (Math.abs(t.measured - t.expected) <= TOLERANCE_DB) t.verdict = 'active';
  else if (Math.abs(t.measured) <= TOLERANCE_DB) t.verdict = 'inactive';
  else t.verdict = 'unclear';
  return t;
}
