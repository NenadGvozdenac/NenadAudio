// Frequency response of Equalizer APO filters (RBJ Audio EQ Cookbook biquads at 48 kHz).
(function () {
  const FS = 48000;
  const SQRT1_2 = Math.SQRT1_2;

  function coeffs(f) {
    const type = f.type.replace(/\s+/g, ' ');
    const fc = Math.min(f.fc || 1000, FS / 2 - 1);
    const gain = f.gain || 0;
    let q = f.q;
    if (q == null && f.bw != null) {
      // bandwidth in octaves to Q
      const p = Math.pow(2, f.bw);
      q = Math.sqrt(p) / (p - 1);
    }
    const w0 = (2 * Math.PI * fc) / FS;
    const cos = Math.cos(w0);
    const sin = Math.sin(w0);
    const A = Math.pow(10, gain / 40);
    const qq = q || SQRT1_2;
    const alpha = sin / (2 * qq);
    const sA = 2 * Math.sqrt(A) * alpha;
    let b0, b1, b2, a0, a1, a2;
    switch (type) {
      case 'PK':
      case 'PEQ':
        b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A;
        a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A;
        break;
      case 'LS': case 'LSC': case 'LS 6DB': case 'LS 12DB': case 'LSQ':
        b0 = A * (A + 1 - (A - 1) * cos + sA); b1 = 2 * A * (A - 1 - (A + 1) * cos); b2 = A * (A + 1 - (A - 1) * cos - sA);
        a0 = A + 1 + (A - 1) * cos + sA; a1 = -2 * (A - 1 + (A + 1) * cos); a2 = A + 1 + (A - 1) * cos - sA;
        break;
      case 'HS': case 'HSC': case 'HS 6DB': case 'HS 12DB': case 'HSQ':
        b0 = A * (A + 1 + (A - 1) * cos + sA); b1 = -2 * A * (A - 1 + (A + 1) * cos); b2 = A * (A + 1 + (A - 1) * cos - sA);
        a0 = A + 1 - (A - 1) * cos + sA; a1 = 2 * (A - 1 - (A + 1) * cos); a2 = A + 1 - (A - 1) * cos - sA;
        break;
      case 'LP': case 'LPQ':
        b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2;
        a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'HP': case 'HPQ':
        b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2;
        a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'BP':
        b0 = alpha; b1 = 0; b2 = -alpha;
        a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      case 'NO':
        b0 = 1; b1 = -2 * cos; b2 = 1;
        a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
        break;
      default:
        return null; // AP and unknown types do not change magnitude
    }
    return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
  }

  function magDb(c, freq) {
    const w = (2 * Math.PI * freq) / FS;
    const c1 = Math.cos(w), s1 = Math.sin(w), c2 = Math.cos(2 * w), s2 = Math.sin(2 * w);
    const nr = c[0] + c[1] * c1 + c[2] * c2;
    const ni = -(c[1] * s1 + c[2] * s2);
    const dr = 1 + c[3] * c1 + c[4] * c2;
    const di = -(c[3] * s1 + c[4] * s2);
    const mag2 = (nr * nr + ni * ni) / (dr * dr + di * di);
    return 10 * Math.log10(Math.max(mag2, 1e-12));
  }

  function graphicDb(points, freq) {
    if (!points.length) return 0;
    if (freq <= points[0].f) return points[0].g;
    const last = points[points.length - 1];
    if (freq >= last.f) return last.g;
    for (let i = 1; i < points.length; i++) {
      if (freq <= points[i].f) {
        const p0 = points[i - 1], p1 = points[i];
        const t = (Math.log(freq) - Math.log(p0.f)) / (Math.log(p1.f) - Math.log(p0.f));
        return p0.g + t * (p1.g - p0.g);
      }
    }
    return 0;
  }

  // Returns [{f, db}] across 20 Hz - 20 kHz for the active filters (preamp excluded).
  window.eqResponse = function (eq, count) {
    const n = count || 260;
    const cs = eq.filters.filter((f) => f.on && f.fc).map(coeffs).filter(Boolean);
    const out = [];
    for (let i = 0; i < n; i++) {
      const f = 20 * Math.pow(1000, i / (n - 1));
      let db = 0;
      for (const c of cs) db += magDb(c, f);
      for (const g of eq.graphic) db += graphicDb(g.points, f);
      out.push({ f, db });
    }
    return out;
  };

  window.eqValueAt = function (eq, freq) {
    let db = 0;
    for (const f of eq.filters) {
      if (!f.on || !f.fc) continue;
      const c = coeffs(f);
      if (c) db += magDb(c, freq);
    }
    for (const g of eq.graphic) db += graphicDb(g.points, freq);
    return db;
  };
})();
