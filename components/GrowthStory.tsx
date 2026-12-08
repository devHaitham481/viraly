import type { Report } from "@/lib/report";
import { roleOf } from "@/lib/channels";
import { displayTitle } from "@/lib/display";
import { compact, niceStep, packRows, segment, tangents } from "@/lib/curve";
import { buildLanes, shortLabel, timeDomain, type Chip, type Lane } from "@/lib/story";
import { fmtInt, longDate, monthYear } from "@/lib/text";

/**
 * The whole story on one time axis: the growth curve with the moments pinned to it, and under it one
 * lane per channel family with every move as a chip.
 *
 * Three rules make it ours rather than a traffic chart with stickers on:
 *   - **The curve is only where we measured.** Each snapshot is a dot; months with none are dashed;
 *     before the first snapshot there is no line at all, just a labelled band.
 *   - **Lanes we can't see into are drawn, hatched, and named.** An empty "Paid ads" lane says "we
 *     can't see ads", never "they ran none".
 *   - **A filled chip means growth rose right after it — timing, not proof.** Steps the readings
 *     can't tell apart share one chip.
 *
 * Server-rendered SVG and HTML, no chart library. The lanes are HTML so chips stay crisp text and
 * links; they share the curve's horizontal scale through the same padding fractions.
 */

const W = 1000;
const PAD_L = 150;
const PAD_R = 24;
const PLOT_H = 220;
const AXIS_H = 26;
const ROW_H = 28;
const BOX_H = 22;
/** A stretch this long with no snapshot is drawn dashed — a solid line invites reading off it. */
const GAP_DAYS = 120;

const LEFT_PCT = (PAD_L / W) * 100;
const RIGHT_PCT = (PAD_R / W) * 100;

export function GrowthStory({ report }: { report: Report }) {
  const { t0, t1 } = timeDomain(report);
  const span = Math.max(1, t1 - t0);
  const x = (t: number) => PAD_L + ((t - t0) / span) * (W - PAD_L - PAD_R);

  const points = report.metrics
    .filter((m) => m.metric === "ios_rating_count" && typeof m.value === "number")
    .map((m) => ({ t: Date.parse(m.date), v: m.value as number, date: m.date }))
    .sort((a, b) => a.t - b.t);
  const hasCurve = points.length >= 3;

  // Callouts: the moments, labelled in mono so their width is predictable, stacked above the plot.
  const callouts = packRows(
    report.moments.map((s) => {
      const lead = s.events.find((e) => roleOf(e) === "action") ?? s.events[0];
      const label = shortLabel(lead, 32) + (s.impact.verdict === "accelerated" ? " ↑" : s.impact.verdict === "slowed" ? " ↓" : "");
      const t = Math.min(t1, Math.max(t0, Date.parse(s.date)));
      return { s, lead, label, t, x: x(t) - 8, width: label.length * 6.6 + 18 };
    }),
    W - PAD_R,
    { maxRows: 4 },
  ).filter((c) => c.row >= 0);
  const bandRows = callouts.length ? Math.max(...callouts.map((c) => c.row)) + 1 : 0;
  const BAND = bandRows ? bandRows * ROW_H + 16 : 12;
  const H = BAND + PLOT_H + AXIS_H;
  const base = BAND + PLOT_H;

  const vMax = hasCurve ? Math.max(...points.map((p) => p.v)) : 1;
  const step = niceStep(vMax);
  const vTop = Math.ceil(vMax / step) * step;
  const y = (v: number) => base - (v / vTop) * (PLOT_H - 12);

  const xs = points.map((p) => x(p.t));
  const ys = points.map((p) => y(p.v));
  const m = hasCurve ? tangents(xs, ys) : [];
  const curve = hasCurve ? `M${xs[0].toFixed(1)},${ys[0].toFixed(1)} ${points.slice(1).map((_, i) => segment(xs, ys, m, i)).join(" ")}` : "";
  const area = hasCurve ? `${curve} L${xs.at(-1)!.toFixed(1)},${base} L${xs[0].toFixed(1)},${base} Z` : "";
  const gaps = points
    .slice(1)
    .map((p, i) => ({ i, gap: (p.t - points[i].t) / 86_400_000 > GAP_DAYS }))
    .filter((g) => g.gap);

  const valueAt = (t: number) => {
    if (!hasCurve || t < points[0].t) return null;
    const i = points.findIndex((p) => p.t >= t);
    if (i === -1) return points.at(-1)!.v;
    if (i === 0) return points[0].v;
    const a = points[i - 1];
    const b = points[i];
    return a.v + ((b.v - a.v) * (t - a.t)) / Math.max(1, b.t - a.t);
  };

  const years: number[] = [];
  for (let yr = new Date(t0).getUTCFullYear() + 1; Date.UTC(yr, 0, 1) <= t1; yr++) years.push(yr);

  // What came before the first snapshot: launch, or just "no snapshot yet".
  const launch = report.insights.launch_date;
  const preLabel =
    hasCurve && launch && Math.abs(Date.parse(launch) - points[0].t) < 45 * 86_400_000 ? "Before launch" : "No snapshot yet";

  const i = report.insights;
  const windows = hasCurve && i.growth_windows
    ? [
        { w: i.growth_windows.early, rate: i.growth_early, name: "first year" },
        { w: i.growth_windows.recent, rate: i.growth_recent, name: "lately" },
      ].filter((g) => g.w && g.rate !== null)
    : [];

  const outcomes = report.events.filter((e) => roleOf(e) === "outcome" && Date.parse(e.date) >= t0 && Date.parse(e.date) <= t1);
  const lanes = buildLanes(report, W - PAD_L - PAD_R);
  const latest = points.at(-1);

  return (
    <figure className="overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-5 pt-5 sm:px-6">
        <div>
          <div className="text-[13px] font-medium text-[var(--color-muted)]">App Store ratings</div>
          {latest ? (
            <>
              <div className="tabular mt-1 text-[28px] font-semibold leading-none tracking-[-0.02em]">{fmtInt(latest.v)}</div>
              <div className="mt-1 text-xs text-[var(--color-muted)]">
                {points.length} snapshots, {monthYear(points[0].date)} – {monthYear(latest.date)}
              </div>
            </>
          ) : (
            <div className="mt-1 text-sm text-[var(--color-muted)]">No ratings snapshots — moves only.</div>
          )}
        </div>
        <Legend />
      </div>

      {/* On a phone the canvas keeps its width and scrolls in its own box, opening on the recent end. */}
      <div dir="rtl" className="mt-3 overflow-x-auto">
        <div dir="ltr" className="min-w-[920px] px-2 pb-2 sm:px-3">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={latest ? `App Store ratings grew from ${fmtInt(points[0].v)} to ${fmtInt(latest.v)}` : "Moves over time"}>
            <defs>
              <linearGradient id="story-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.16" />
                <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0" />
              </linearGradient>
              <pattern id="story-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-line)" strokeWidth="2" />
              </pattern>
            </defs>

            {/* Value grid */}
            {hasCurve &&
              Array.from({ length: Math.round(vTop / step) + 1 }, (_, k) => k * step).map((v) => (
                <g key={v}>
                  <line x1={PAD_L} x2={W - PAD_R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" strokeDasharray={v === 0 ? undefined : "3 4"} />
                  <text x={PAD_L - 10} y={y(v) + 4} fontSize="10.5" textAnchor="end" fill="var(--color-subtle)" fontFamily="var(--font-mono)">
                    {compact(v)}
                  </text>
                </g>
              ))}

            {/* Before the first snapshot: no line, a band that says so. */}
            {hasCurve && xs[0] - PAD_L > 40 && (
              <g>
                <rect x={PAD_L} y={BAND} width={xs[0] - PAD_L} height={PLOT_H} fill="url(#story-hatch)" opacity="0.7" />
                <text x={PAD_L + 8} y={base - 10} fontSize="10.5" fill="var(--color-muted)" fontFamily="var(--font-mono)">
                  {preLabel}
                </text>
              </g>
            )}

            {/* The two growth windows the headline compares. */}
            {windows.map(({ w, rate, name }) => {
              const a = x(Date.parse(w!.from));
              const b = x(Date.parse(w!.to));
              const text = `${fmtInt(rate!)}/mo ${name}`;
              const fits = b - a > text.length * 6.3 + 12;
              return (
                <g key={name}>
                  <rect x={a} y={BAND} width={Math.max(2, b - a)} height={PLOT_H} fill="var(--color-accent)" opacity="0.05" />
                  <text
                    x={fits ? a + 6 : b - 4}
                    y={BAND + 14}
                    fontSize="10.5"
                    textAnchor={fits ? "start" : "end"}
                    fill="var(--color-accent)"
                    fontFamily="var(--font-mono)"
                  >
                    {text}
                  </text>
                </g>
              );
            })}

            {years.map((yr) => (
              <g key={yr}>
                <line x1={x(Date.UTC(yr, 0, 1))} x2={x(Date.UTC(yr, 0, 1))} y1={base} y2={base + 4} stroke="var(--color-line-strong)" />
                <text x={x(Date.UTC(yr, 0, 1))} y={H - 6} fontSize="10.5" textAnchor="middle" fill="var(--color-subtle)" fontFamily="var(--font-mono)">
                  {yr}
                </text>
              </g>
            ))}

            {hasCurve && (
              <>
                <path d={area} fill="url(#story-fill)" />
                <path d={curve} fill="none" stroke="var(--color-accent)" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
                {gaps.map(({ i: k }) => (
                  <path
                    key={k}
                    d={`M${xs[k].toFixed(1)},${ys[k].toFixed(1)} ${segment(xs, ys, m, k)}`}
                    fill="none"
                    stroke="#fff"
                    strokeWidth="3.5"
                    strokeDasharray="3 5"
                    strokeDashoffset="-3"
                  />
                ))}
                {points.map((p, k) => (
                  <circle key={k} cx={xs[k]} cy={ys[k]} r="2.6" fill="#fff" stroke="var(--color-accent)" strokeWidth="1.5">
                    <title>{`${longDate(p.date)} · ${fmtInt(p.v)} ratings`}</title>
                  </circle>
                ))}
              </>
            )}

            {outcomes.map((e, k) => {
              const cx = x(Date.parse(e.date));
              return (
                <rect key={k} x={cx - 4} y={base - 4} width="8" height="8" transform={`rotate(45 ${cx} ${base})`} fill="var(--color-ink)">
                  <title>{`${longDate(e.date)} · ${displayTitle(e)}`}</title>
                </rect>
              );
            })}

            {/* Callouts: label above, a leader down to the curve (or the baseline before it exists). */}
            {callouts.map(({ s, lead, label, t, row, left }) => {
              const cx = x(t);
              const v = valueAt(t);
              const cy = v === null ? base : y(v);
              const top = BAND - 8 - BOX_H - row * ROW_H;
              const width = label.length * 6.6 + 18;
              return (
                <a key={s.date} href={lead.url} target="_blank" rel="noreferrer noopener">
                  <title>{`${longDate(s.date)} · ${s.events.map(displayTitle).join(" · ")}`}</title>
                  <line x1={cx} x2={cx} y1={top + BOX_H} y2={cy - 5} stroke="var(--color-ink)" strokeOpacity="0.28" strokeWidth="1" />
                  <rect x={left} y={top} width={width} height={BOX_H} rx="6" fill="#fff" stroke="var(--color-line-strong)" />
                  <text x={left + 9} y={top + 15} fontSize="11" fill="var(--color-ink)" fontFamily="var(--font-mono)">
                    {label}
                  </text>
                  <circle cx={cx} cy={cy} r="5" fill="var(--color-ink)" stroke="#fff" strokeWidth="2" />
                </a>
              );
            })}
          </svg>

          <div className="mt-1 border-t border-[var(--color-line)]">
            {lanes.map((lane) => (
              <LaneRow key={lane.family} lane={lane} />
            ))}
          </div>
        </div>
      </div>

      <figcaption className="border-t border-[var(--color-line)] bg-[var(--color-paper)] px-5 py-3 text-xs leading-relaxed text-[var(--color-muted)] sm:px-6">
        {report.basis}
        {outcomes.length > 0 && <> ◆ {outcomes.map(displayTitle).join("; ")}.</>}
      </figcaption>
    </figure>
  );
}

function Legend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--color-muted)]">
      <li className="flex items-center gap-1.5">
        <span className="size-2.5 rounded-full border-[1.5px] border-[var(--color-accent)] bg-white" /> Snapshot
      </li>
      <li className="flex items-center gap-1.5">
        <span className="rounded-[5px] bg-[var(--color-up)] px-1.5 py-px text-[10px] font-semibold text-white">↑</span> Growth rose right after
      </li>
      <li className="flex items-center gap-1.5">
        <span className="rounded-[5px] border border-[var(--color-down)]/40 px-1.5 py-px text-[10px] font-semibold text-[var(--color-down)]">↓</span> Slowed after
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-3.5 w-5 rounded-[4px] border border-dashed border-[var(--color-line-strong)]" /> By others
      </li>
      <li className="flex items-center gap-1.5">
        <span className="h-3.5 w-5 rounded-[4px] bg-[repeating-linear-gradient(45deg,var(--color-line)_0_2px,transparent_2px_6px)]" /> Can&rsquo;t be seen
      </li>
    </ul>
  );
}

const CHIP_ROW = 30;

function LaneRow({ lane }: { lane: Lane }) {
  const labelled = lane.chips.filter((c) => c.row >= 0);
  const dots = lane.chips.filter((c) => c.row < 0);
  const empty = lane.chips.length === 0;
  const height = empty ? 52 : lane.rows * CHIP_ROW + (dots.length ? 18 : 0) + 14;
  const hidden = lane.blind.length + lane.unchecked.length;

  return (
    // A flex row, not absolute boxes: the label column can then stay frozen at the left edge while
    // a phone scrolls the lanes sideways.
    <div className="flex border-b border-[var(--color-line)] last:border-b-0" style={{ height }}>
      <div
        className="sticky left-0 z-10 flex shrink-0 flex-col justify-center bg-white/95 pl-3 pr-2 backdrop-blur-[2px]"
        style={{ flexBasis: `${LEFT_PCT}%` }}
      >
        <div className="flex items-center gap-1.5 text-[12.5px] font-semibold leading-tight">
          <span className="size-2 shrink-0 rounded-full" style={{ background: lane.color }} />
          {lane.label}
        </div>
        {!empty && hidden > 0 && (
          <div
            className="mt-0.5 pl-3.5 text-[11px] text-[var(--color-muted)]"
            title={[...lane.blind, ...lane.unchecked].join(" · ")}
          >
            +{hidden} we can&rsquo;t see
          </div>
        )}
      </div>

      <div className="relative flex-1" style={{ marginRight: `${RIGHT_PCT}%` }}>
        {empty ? (
          <EmptyLane lane={lane} />
        ) : (
          <>
            {labelled.map((c, k) => (
              <ChipLink key={k} chip={c} color={lane.color} />
            ))}
            {dots.map((c, k) => (
              <a
                key={`d${k}`}
                href={c.url}
                target="_blank"
                rel="noreferrer noopener"
                title={`${longDate(c.date)} · ${c.title}`}
                className="absolute size-2 -translate-x-1/2 rounded-full ring-2 ring-white hover:scale-150"
                style={{ left: `${c.at * 100}%`, top: lane.rows * CHIP_ROW + 10, background: lane.color }}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

const TONE: Record<Chip["verdict"], string> = {
  accelerated: "bg-[var(--color-up)] text-white border-transparent",
  slowed: "bg-white text-[var(--color-down)] border-[var(--color-down)]/40",
  steady: "bg-white text-[var(--color-ink)] border-[var(--color-line-strong)]",
  unknown: "bg-white text-[var(--color-ink)] border-[var(--color-line-strong)]",
};
const ARROW: Record<Chip["verdict"], string> = { accelerated: "↑", slowed: "↓", steady: "→", unknown: "" };

function ChipLink({ chip, color }: { chip: Chip; color: string }) {
  const pos = chip.anchor === "start" ? { left: `${chip.at * 100}%` } : { right: `${(1 - chip.at) * 100}%` };
  const edge = chip.anchor === "start" ? { borderLeftColor: color, borderLeftWidth: 3 } : { borderRightColor: color, borderRightWidth: 3 };
  return (
    <a
      href={chip.url}
      target="_blank"
      rel="noreferrer noopener"
      title={`${longDate(chip.date)} · ${chip.title}`}
      className={`absolute flex h-[24px] items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-2 text-[12px] font-medium shadow-[0_1px_0_rgb(10_10_11/0.03)] transition hover:-translate-y-px hover:shadow-[var(--shadow-raised)] ${TONE[chip.verdict]} ${chip.byOthers ? "border-dashed" : ""}`}
      style={{ ...pos, top: chip.row * CHIP_ROW + 8, ...(chip.verdict === "accelerated" ? {} : edge) }}
    >
      {ARROW[chip.verdict] && <span className="font-semibold">{ARROW[chip.verdict]}</span>}
      {chip.label}
      {chip.extra > 0 && (
        <span className={`rounded px-1 text-[10.5px] ${chip.verdict === "accelerated" ? "bg-white/20" : "bg-[var(--color-paper)] text-[var(--color-muted)]"}`}>
          +{chip.extra}
        </span>
      )}
    </a>
  );
}

/** A lane with nothing on it says which kind of nothing: can't see, didn't check, or looked and found none. */
function EmptyLane({ lane }: { lane: Lane }) {
  const parts: string[] = [];
  if (lane.blind.length) parts.push(`Can't be seen from public data: ${lane.blind.join(", ")}`);
  if (lane.unchecked.length) parts.push(`Not checked this time: ${lane.unchecked.join(", ")}`);
  if (lane.empty.length) parts.push(`Looked, found nothing: ${lane.empty.join(", ")}`);
  const hatched = lane.blind.length > 0;
  return (
    <div
      className={`absolute inset-x-0 inset-y-2 flex items-center rounded-md px-3 text-[12px] text-[var(--color-muted)] ${
        hatched ? "bg-[repeating-linear-gradient(45deg,var(--color-paper)_0_6px,#fff_6px_12px)] ring-1 ring-inset ring-[var(--color-line)]" : ""
      }`}
    >
      <span className="truncate" title={parts.join(" · ")}>
        {parts.join(" · ")}
      </span>
    </div>
  );
}
