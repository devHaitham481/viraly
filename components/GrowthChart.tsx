import type { Event, Metric } from "@/lib/schema";
import type { Step } from "@/lib/impact";
import { roleOf } from "@/lib/channels";
import { displayTitle } from "@/lib/display";
import { fmtInt, longDate, monthYear } from "@/lib/text";
import { VERDICT, rate } from "./Timeline";

/**
 * The growth curve, with the moments worth reading marked on it.
 *
 * A smooth monotone curve (Fritsch–Carlson): it bends through every snapshot but never overshoots
 * between them, so it can't draw a dip or a bump that no reading shows. Stretches with no snapshot
 * for months stay dashed. Only the moments are marked — numbered, and listed underneath — rather
 * than one tick per event.
 *
 * Inline SVG, no chart library — one series and a handful of markers does not earn a dependency.
 */

const W = 760;
const H = 280;
const PAD = { top: 16, right: 12, bottom: 28, left: 44 };

/** A round step for the value axis: 1, 2 or 5 × a power of ten, about four gridlines tall. */
function niceStep(max: number): number {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
}

const compact = (v: number) =>
  v >= 1_000_000 ? `${+(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${+(v / 1_000).toFixed(1)}k` : String(v);

/** Fritsch–Carlson tangents: monotone between points, so the curve never overshoots a reading. */
function tangents(xs: number[], ys: number[]): number[] {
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

export function GrowthChart({
  metrics,
  events,
  moments = [],
  basis,
}: {
  metrics: Metric[];
  events: Event[];
  moments?: Step[];
  basis?: string;
}) {
  const points = metrics
    .filter((m) => m.metric === "ios_rating_count" && typeof m.value === "number")
    .map((m) => ({ t: Date.parse(m.date), v: m.value as number, date: m.date }))
    .sort((a, b) => a.t - b.t);

  // One live reading is not a series — a two-point line implies a trend we did not measure.
  if (points.length < 3) return null;

  const t0 = points[0].t;
  const t1 = points.at(-1)!.t;
  const vMax = Math.max(...points.map((p) => p.v));
  const step = niceStep(vMax);
  const vTop = Math.ceil(vMax / step) * step;

  const x = (t: number) => PAD.left + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - (v / vTop) * (H - PAD.top - PAD.bottom);

  const xs = points.map((p) => x(p.t));
  const ys = points.map((p) => y(p.v));
  const m = tangents(xs, ys);
  const seg = (i: number) => {
    const dx = (xs[i + 1] - xs[i]) / 3;
    return `C${(xs[i] + dx).toFixed(1)},${(ys[i] + m[i] * dx).toFixed(1)} ${(xs[i + 1] - dx).toFixed(1)},${(ys[i + 1] - m[i + 1] * dx).toFixed(1)} ${xs[i + 1].toFixed(1)},${ys[i + 1].toFixed(1)}`;
  };
  const curve = `M${xs[0].toFixed(1)},${ys[0].toFixed(1)} ${points.slice(1).map((_, i) => seg(i)).join(" ")}`;
  const area = `${curve} L${xs.at(-1)!.toFixed(1)},${H - PAD.bottom} L${xs[0].toFixed(1)},${H - PAD.bottom} Z`;

  /**
   * A stretch with no snapshot for months is drawn dashed: a solid line across a 282-day hole
   * invites a reader to read a value off a month nobody measured.
   */
  const GAP_DAYS = 120;
  const gapSegs = points
    .slice(1)
    .map((p, i) => ({ i, gap: (p.t - points[i].t) / 86_400_000 > GAP_DAYS }))
    .filter((s) => s.gap);

  /** The curve's height at any time, for placing a marker on the line. */
  const valueAt = (t: number) => {
    const i = points.findIndex((p) => p.t >= t);
    if (i <= 0) return points[0].v;
    const a = points[i - 1];
    const b = points[i];
    return a.v + ((b.v - a.v) * (t - a.t)) / Math.max(1, b.t - a.t);
  };

  const gridValues = Array.from({ length: Math.round(vTop / step) + 1 }, (_, k) => k * step);
  const years: number[] = [];
  for (let yr = new Date(t0).getUTCFullYear() + 1; Date.UTC(yr, 0, 1) <= t1; yr++) years.push(yr);

  // A moment just outside the snapshots (a launch three days before the first one) is pinned to the
  // edge rather than dropped — dropping it left the numbering starting at 2.
  const EDGE_MS = 45 * 86_400_000;
  const marks = moments
    .map((s) => ({ s, t: Date.parse(s.date) }))
    .filter((mk) => !Number.isNaN(mk.t) && mk.t >= t0 - EDGE_MS && mk.t <= t1 + EDGE_MS)
    .map((mk, i) => ({ ...mk, k: i + 1, t: Math.min(t1, Math.max(t0, mk.t)) }));
  const outcomes = events.filter((e) => {
    const t = Date.parse(e.date);
    return roleOf(e) === "outcome" && t >= t0 && t <= t1;
  });
  const latest = points.at(-1)!;

  return (
    <figure className="overflow-hidden rounded-xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-end justify-between gap-4 px-5 pt-5 sm:px-6">
        <div>
          <div className="text-[13px] font-medium text-[var(--color-muted)]">App Store ratings</div>
          <div className="tabular mt-1 text-[28px] font-semibold leading-none tracking-[-0.02em]">{fmtInt(latest.v)}</div>
          <div className="mt-1 text-xs text-[var(--color-muted)]">
            {monthYear(points[0].date)} – {monthYear(latest.date)} · {points.length} snapshots
          </div>
        </div>
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
          <li className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-[var(--color-accent)]" /> Ratings
          </li>
          <li className="flex items-center gap-1.5">
            <span className="h-0 w-4 border-t-2 border-dashed border-[var(--color-accent)] opacity-60" /> No snapshot
          </li>
          {marks.length > 0 && (
            <li className="flex items-center gap-1.5">
              <span className="grid size-4 place-items-center rounded-full bg-[var(--color-ink)] text-[9px] font-semibold text-white">1</span> Moment
            </li>
          )}
          {outcomes.length > 0 && (
            <li className="flex items-center gap-1.5">
              <span className="size-2 rotate-45 bg-[var(--color-ink)]" /> Milestone
            </li>
          )}
        </ul>
      </div>

      {/* On a phone the drawing keeps its size and scrolls in its own box, opening on the recent end. */}
      <div dir="rtl" className="mt-2 overflow-x-auto px-2 sm:px-3">
        <div dir="ltr" className="min-w-[600px]">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full"
            role="img"
            aria-label={`App Store ratings grew from ${fmtInt(points[0].v)} to ${fmtInt(latest.v)}`}
          >
            <defs>
              <linearGradient id="growth-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.18" />
                <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
              </linearGradient>
            </defs>

            {gridValues.map((v) => (
              <g key={v}>
                <line
                  x1={PAD.left}
                  x2={W - PAD.right}
                  y1={y(v)}
                  y2={y(v)}
                  stroke="var(--color-line)"
                  strokeWidth="1"
                  strokeDasharray={v === 0 ? undefined : "3 4"}
                />
                <text x={PAD.left - 10} y={y(v) + 4} fontSize="10.5" textAnchor="end" fill="var(--color-subtle)" fontFamily="var(--font-mono)">
                  {compact(v)}
                </text>
              </g>
            ))}
            {years.map((yr) => (
              <text key={yr} x={x(Date.UTC(yr, 0, 1))} y={H - 6} fontSize="10.5" textAnchor="middle" fill="var(--color-subtle)" fontFamily="var(--font-mono)">
                {yr}
              </text>
            ))}

            <path d={area} fill="url(#growth-fill)" />
            <path d={curve} fill="none" stroke="var(--color-accent)" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
            {/* Over the solid curve, a white dash pattern turns the no-snapshot stretches into a dashed line. */}
            {gapSegs.map(({ i }) => (
              <path
                key={i}
                d={`M${xs[i].toFixed(1)},${ys[i].toFixed(1)} ${seg(i)}`}
                fill="none"
                stroke="#fff"
                strokeWidth="3.5"
                strokeDasharray="3 5"
                strokeDashoffset="-3"
              />
            ))}
            {points.map((p, i) => (
              <circle key={i} cx={xs[i]} cy={ys[i]} r="2.5" fill="#fff" stroke="var(--color-accent)" strokeWidth="1.5">
                <title>{`${longDate(p.date)} · ${fmtInt(p.v)} ratings`}</title>
              </circle>
            ))}

            {outcomes.map((e, i) => {
              const t = Date.parse(e.date);
              return (
                <rect
                  key={`o${i}`}
                  x={x(t) - 3.5}
                  y={H - PAD.bottom - 3.5}
                  width="7"
                  height="7"
                  transform={`rotate(45 ${x(t)} ${H - PAD.bottom})`}
                  fill="var(--color-ink)"
                >
                  <title>{displayTitle(e)}</title>
                </rect>
              );
            })}

            {marks.map(({ s, k, t }) => {
              const cx = x(t);
              const cy = y(valueAt(t));
              return (
                <g key={k}>
                  <line x1={cx} x2={cx} y1={cy + 9} y2={H - PAD.bottom} stroke="var(--color-ink)" strokeWidth="1" strokeDasharray="2 3" opacity="0.22" />
                  <circle cx={cx} cy={cy} r="9" fill="var(--color-ink)" stroke="#fff" strokeWidth="2" />
                  <text x={cx} y={cy + 3.5} fontSize="10" fontWeight="600" textAnchor="middle" fill="#fff">
                    {k}
                  </text>
                  <title>{`${longDate(s.date)} · ${displayTitle(s.events[0])}`}</title>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {marks.length > 0 && (
        <ol className="divide-y divide-[var(--color-line)] border-t border-[var(--color-line)]">
          {marks.map(({ s, k }) => {
            const v = s.impact.verdict === "unknown" ? null : VERDICT[s.impact.verdict];
            const extra = s.events.length - 1;
            return (
              <li key={k} className="grid grid-cols-[auto_1fr] items-start gap-x-4 gap-y-1 px-5 py-3 text-sm sm:grid-cols-[auto_7.5rem_1fr_auto] sm:items-center sm:px-6">
                <span className="grid size-5 place-items-center rounded-full bg-[var(--color-ink)] text-[10px] font-semibold text-white">{k}</span>
                <span className="tabular text-[13px] text-[var(--color-muted)]">{longDate(s.date)}</span>
                <span className="col-start-2 min-w-0 sm:col-start-auto">
                  <a
                    href={s.events[0].url}
                    target="_blank"
                    rel="noreferrer noopener"
                    title={s.events[0].title}
                    className="underline-offset-4 hover:underline"
                  >
                    {displayTitle(s.events[0])}
                  </a>
                  {extra > 0 && <span className="text-[var(--color-muted)]"> +{extra} more</span>}
                </span>
                <span className="col-start-2 sm:col-start-auto">
                  {v && (
                    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap ${v.cls}`}>
                      {v.arrow} {v.label} · {rate(s.impact.velocity_before)} → {rate(s.impact.velocity_after)}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <figcaption className="border-t border-[var(--color-line)] bg-[var(--color-paper)] px-5 py-3 text-xs leading-relaxed text-[var(--color-muted)] sm:px-6">
        {basis}
        {outcomes.length > 0 && <> ◆ {outcomes.map(displayTitle).join("; ")}.</>}
      </figcaption>
    </figure>
  );
}
