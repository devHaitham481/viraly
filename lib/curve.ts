/**
 * Drawing helpers shared by every chart that plots a growth series. No rendering here — just the
 * maths, so two charts can't disagree about where a curve bends.
 */

/** A round step for the value axis: 1, 2 or 5 × a power of ten, about four gridlines tall. */
export function niceStep(max: number): number {
  const raw = Math.max(max, 1) / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
}

export const compact = (v: number) =>
  v >= 1_000_000 ? `${+(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${+(v / 1_000).toFixed(1)}k` : String(v);

/** Fritsch–Carlson tangents: monotone between points, so the curve never overshoots a reading. */
export function tangents(xs: number[], ys: number[]): number[] {
  const n = xs.length;
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / Math.max(1e-9, x - xs[i]));
  const m = xs.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const t = 3 / Math.sqrt(s);
      m[i] = t * a * d[i];
      m[i + 1] = t * b * d[i];
    }
  }
  return m;
}

/** The cubic segment from point i to i+1, for an SVG path. */
export function segment(xs: number[], ys: number[], m: number[], i: number): string {
  const dx = (xs[i + 1] - xs[i]) / 3;
  return `C${(xs[i] + dx).toFixed(1)},${(ys[i] + m[i] * dx).toFixed(1)} ${(xs[i + 1] - dx).toFixed(1)},${(ys[i + 1] - m[i + 1] * dx).toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`;
}

/**
 * Row packing for labels on a time axis. Labels are placed in priority order, each in the lowest row
 * where it overlaps nothing already there; a label that fits in none of `maxRows` gets row -1 and is
 * drawn as a dot instead. Labels start at their date and flip to end there when they would run off
 * the right edge. Pure, so the layout is testable without a browser.
 */
export function packRows<T extends { x: number; width: number; priority?: number }>(
  items: T[],
  right: number,
  { gap = 6, maxRows = Infinity }: { gap?: number; maxRows?: number } = {},
): (T & { row: number; left: number; anchor: "start" | "end" })[] {
  const rows: [number, number][][] = [];
  const placed = new Map<T, { row: number; left: number; anchor: "start" | "end" }>();
  const order = [...items].sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || a.x - b.x);
  for (const it of order) {
    const anchor: "start" | "end" = it.x + it.width > right ? "end" : "start";
    const left = anchor === "start" ? it.x : it.x - it.width;
    const free = (r: [number, number][]) => r.every(([l, e]) => left + it.width + gap <= l || e + gap <= left);
    let row = rows.findIndex(free);
    if (row === -1 && rows.length < maxRows) row = rows.push([]) - 1;
    if (row !== -1) rows[row].push([left, left + it.width]);
    placed.set(it, { row, left, anchor });
  }
  return [...items].sort((a, b) => a.x - b.x).map((it) => ({ ...it, ...placed.get(it)! }));
}
