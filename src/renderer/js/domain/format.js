// Text formatting.

export const plural = (n, one, many) => (n === 1 ? one : many);

export function fmtHz(f) {
  if (f == null) return '-';
  return f >= 1000 ? `${+(f / 1000).toFixed(f % 1000 ? 2 : 0)} kHz` : `${+f.toFixed(1)} Hz`;
}

export function fmtHours(h) {
  if (h == null) return null;
  if (h >= 48) return `about ${Math.round(h / 24)} days`;
  if (h >= 1) return `about ${Math.round(h)} h`;
  return `about ${Math.round(h * 60)} min`;
}
