import type { Event, Metric } from "@/lib/schema";
import type { Step } from "@/lib/impact";
import { roleOf } from "@/lib/channels";
import { displayTitle } from "@/lib/display";
import { fmtInt, longDate } from "@/lib/text";
import { VERDICT, rate } from "./Timeline";

/**
 * The growth curve, with the moments worth reading marked on it.
 *
 * It used to draw a tick for every one of ~46 events across the top — a barcode nobody could read —
 * on a pale line with two axis labels. Now it draws only the moments (the launch, every move followed
 * by a change, the first price change, headline rewrites), numbered, with a list underneath, plus
 * gridlines and year ticks so a value can actually be read off it.
 *
 * Inline SVG, no chart library — one series and a handful of markers does not earn a dependency.
 */

const W = 760;
const H = 300;
const PAD = { top: 20, right: 16, bottom: 30, left: 56 };

/** A round step for the value axis: 1, 2 or 5 × a power of ten, about four gridlines tall. */
function niceStep(max: number): number {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
}

const compact = (v: number) =>
  v >= 1_000_000 ? `${+(v / 1_000_000).toFixed(1)}M` : v >= 1_000 ? `${+(v / 1_000).toFixed(1)}k` : String(v);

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
    .map((m) => ({ t: Date.parse(m.date), v: m.value as number }))
    .sort((a, b) => a.t - b.t);

  // One live reading is not a series — a two-point line implies a trend we did not measure.
  if (points.length < 3) return null;

  const t0 = points[0].t;
  const t1 = points.at(-1)!.t;
  const step = niceStep(Math.max(...points.map((p) => p.v)));
  const vTop = Math.ceil(Math.max(...points.map((p) => p.v)) / step) * step;

  const x = (t: number) => PAD.left + ((t - t0) / Math.max(1, t1 - t0)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - (v / vTop) * (H - PAD.top - PAD.bottom);

  /** The curve's height at any time, for placing a marker on the line rather than above it. */
  const valueAt = (t: number) => {
    const i = points.findIndex((p) => p.t >= t);
    if (i <= 0) return points[0].v;
    const a = points[i - 1];
    const b = points[i];
    return a.v + ((b.v - a.v) * (t - a.t)) / Math.max(1, b.t - a.t);
  };

  /**
   * Segments spanning a long gap between snapshots are drawn dashed: a solid line across a 282-day
   * hole invites a reader to read a value off a month nobody ever measured.
   */
  const GAP_DAYS = 120;
  const segments = points.slice(1).map((p, i) => ({
    d: `M${x(points[i].t).toFixed(1)},${y(points[i].v).toFixed(1)} L${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`,
    interpolated: (p.t - points[i].t) / 86_400_000 > GAP_DAYS,
  }));
  const gaps = segments.filter((s) => s.interpolated).length;
  const area =
    points.map((p, i) => `${i ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(" ") +
    ` L${x(t1).toFixed(1)},${H - PAD.bottom} L${x(t0).toFixed(1)},${H - PAD.bottom} Z`;

  const gridValues = Array.from({ length: Math.round(vTop / step) + 1 }, (_, k) => k * step);
  const years: number[] = [];
  for (let yr = new Date(t0).getUTCFullYear() + 1; Date.UTC(yr, 0, 1) <= t1; yr++) years.push(yr);

  const inRange = (t: number) => !Number.isNaN(t) && t >= t0 && t <= t1;
  // A moment just outside the snapshots (HabitKit launched three days before its first one) is pinned
  // to the edge rather than dropped — dropping it left the numbering starting at 2.
  const EDGE_MS = 45 * 86_400_000;
  const marks = moments
    .map((s) => ({ s, t: Date.parse(s.date) }))
    .filter((m) => !Number.isNaN(m.t) && m.t >= t0 - EDGE_MS && m.t <= t1 + EDGE_MS)
    .map((m, i) => ({ ...m, k: i + 1, t: Math.min(t1, Math.max(t0, m.t)) }));
  const outcomes = events.filter((e) => roleOf(e) === "outcome" && inRange(Date.parse(e.date)));

  return (
    <figure>
      {/* On a phone the whole drawing shrank to ~300px and its labels to ~4px. Below 600px it keeps
          its size and scrolls inside its own box; the page itself never scrolls sideways. */}
      {/* `dir="rtl"` on the scroller only, so a phone opens on the recent end — where growth usually is. */}
      <div dir="rtl" className="overflow-x-auto rounded-xl border border-[var(--color-line)] bg-white p-3 sm:p-5">
        <div dir="ltr" className="min-w-[600px]">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          role="img"
          aria-label={`App Store ratings grew from ${fmtInt(points[0].v)} to ${fmtInt(points.at(-1)!.v)}`}
        >
          {gridValues.map((v) => (
            <g key={v}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeWidth="1" />
              <text x={PAD.left - 8} y={y(v) + 4} fontSize="11" textAnchor="end" fill="var(--color-muted)">
                {compact(v)}
              </text>
            </g>
          ))}
          {years.map((yr) => (
            <text key={yr} x={x(Date.UTC(yr, 0, 1))} y={H - 8} fontSize="11" textAnchor="middle" fill="var(--color-muted)">
              {yr}
            </text>
          ))}

          <path d={area} fill="var(--color-accent)" opacity="0.07" />
          {segments.map((s, i) => (
            <path
              key={i}
              d={s.d}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.25"
              strokeLinecap="round"
              strokeDasharray={s.interpolated ? "4 5" : undefined}
              opacity={s.interpolated ? 0.55 : 1}
            />
          ))}
          {points.map((p, i) => (
            <circle key={i} cx={x(p.t)} cy={y(p.v)} r="2.4" fill="var(--color-accent)" />
          ))}

          {outcomes.map((e, i) => {
            const t = Date.parse(e.date);
            return (
              <rect
                key={`o${i}`}
                x={x(t) - 4}
                y={H - PAD.bottom - 4}
                width="8"
                height="8"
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
                <line x1={cx} x2={cx} y1={cy} y2={H - PAD.bottom} stroke="var(--color-ink)" strokeWidth="1" opacity="0.18" />
                <circle cx={cx} cy={cy} r="10" fill="var(--color-ink)" />
                <text x={cx} y={cy + 4} fontSize="11" fontWeight="600" textAnchor="middle" fill="#fff">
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
        <ol className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2">
          {marks.map(({ s, k }) => {
            const v = s.impact.verdict === "unknown" ? null : VERDICT[s.impact.verdict];
            const extra = s.events.length - 1;
            return (
              <li key={k} className="flex gap-3 text-sm">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[var(--color-ink)] text-[11px] font-semibold text-white">
                  {k}
                </span>
                <div className="min-w-0">
                  <div className="text-xs text-[var(--color-muted)]">{longDate(s.date)}</div>
                  <a
                    href={s.events[0].url}
                    target="_blank"
                    rel="noreferrer noopener"
                    title={s.events[0].title}
                    className="leading-snug decoration-[var(--color-line)] underline-offset-4 hover:underline"
                  >
                    {displayTitle(s.events[0])}
                  </a>
                  {extra > 0 && (
                    <span className="text-[var(--color-muted)]"> · and {extra} more</span>
                  )}
                  {v && (
                    <div className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${v.cls}`}>
                      {v.arrow} {v.label} · new ratings {rate(s.impact.velocity_before)} → {rate(s.impact.velocity_after)}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      <figcaption className="mt-4 text-xs leading-relaxed text-[var(--color-muted)]">
        {basis}
        {outcomes.length > 0 && <> ◆ marks a milestone ({outcomes.map(displayTitle).join("; ")}).</>}
        {gaps > 0 && <> Where the line is dashed we had no snapshot for months, so that stretch is drawn, not measured.</>}
      </figcaption>
    </figure>
  );
}
