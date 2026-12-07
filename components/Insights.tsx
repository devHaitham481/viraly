import type { Insights, Milestone, Quality } from "@/lib/insights";
import { fmtInt, longDate, monthYear } from "@/lib/text";
import { cadence } from "@/lib/words";

const PERIOD: Record<string, string> = { week: "wk", month: "mo", year: "yr" };

const fmtDays = (d: number | null) =>
  d === null ? "—" : d < 90 ? `${d} days` : `${Math.round(d / 30.44)} months`;

/**
 * A milestone crossed before our earliest reading has no knowable date. Where the first reading is
 * close to launch an upper bound is still useful; where the archive starts years late it is not.
 */
function milestoneText(m: Milestone | undefined): { value: string; hint?: string } {
  if (!m) return { value: "—" };
  if (m.already_passed) {
    const b = m.days_upper_bound;
    return b !== undefined && b <= 180
      ? { value: `under ${fmtDays(b)}`, hint: "already passed at our first reading" }
      : { value: "before our data", hint: "the archive does not reach back that far" };
  }
  // A tight bracket is a measurement; a wide one is a range, and saying so beats picking its far edge.
  if (m.days !== null) return { value: fmtDays(m.days), hint: m.date ?? undefined };
  if (m.days_min !== null && m.days_max !== null) {
    return {
      value: `${fmtDays(m.days_min)} – ${fmtDays(m.days_max)}`,
      hint: "crossed between two archived readings",
    };
  }
  return { value: "—" };
}

/**
 * Quality read against scale, because neither half means much alone.
 *
 * "4.9" is a vanity number; "4.9 while ratings went 1 → 2,385" is the finding — the app got a
 * hundred times more users without getting worse. A `declined` verdict against a rising count is
 * the inverse and the more urgent one.
 */
function qualityHint(q: Quality): string {
  const move =
    q.first.value === q.last.value ? `stayed at ${q.last.value}` : `went from ${q.first.value} to ${q.last.value}`;
  const scale =
    q.scale_from !== null && q.scale_to !== null
      ? ` while ratings grew from ${fmtInt(q.scale_from)} to ${fmtInt(q.scale_to)}`
      : "";
  const dip = q.low.value < q.last.value ? `; lowest was ${q.low.value}, in ${monthYear(q.low.date)}` : "";
  return `${move}${scale}${dip}`;
}

/** Within ~3 months of the anniversary is close enough to label a reading "year one". */
const nearAnniversary = (day: number) => Math.abs(day - 365) <= 90;

function Figure({
  label,
  value,
  hint,
  loud = false,
}: {
  label: string;
  value: string;
  hint?: string;
  loud?: boolean;
}) {
  return (
    <div className="border-t border-[var(--color-line)] py-4">
      <dt className="text-[12px] font-medium text-[var(--color-muted)]">{label}</dt>
      <dd className={`tabular mt-1 font-semibold tracking-[-0.01em] ${loud ? "text-[20px]" : "text-[17px]"}`}>{value}</dd>
      {hint && <p className="mt-1 text-xs leading-snug text-[var(--color-muted)]">{hint}</p>}
    </div>
  );
}

/**
 * The benchmark panel.
 *
 * Everything here is arithmetic on rows already collected — no extra request — and it is the part a
 * founder actually acts on. "33 ratings at the end of year one" answers *am I failing, or is this
 * normal?*, which a chronological list never does.
 */
/** `bare` drops the panel's own heading, for when a section title already introduces it. */
export function InsightsPanel({ insights: i, name, bare = false }: { insights: Insights; name: string; bare?: boolean }) {
  if (!i.launch_date) return null;

  const m100 = i.milestones.find((m) => m.ratings === 100);
  const m1k = i.milestones.find((m) => m.ratings === 1_000);

  return (
    <section className={bare ? "" : "mt-12"}>
      {!bare && (
        <>
          <h2 className="text-sm font-medium text-[var(--color-muted)]">The numbers</h2>
          <p className="mt-1 text-sm text-[var(--color-muted)]">
            Derived from the timeline and growth curve above — no extra sources.
          </p>
        </>
      )}

      <dl className={`${bare ? "" : "mt-4 "}grid grid-cols-2 gap-x-8 sm:grid-cols-3`}>
        {i.year_one && (
          <Figure
            // Only call it "after year 1" when the reading is actually near the anniversary.
            label={nearAnniversary(i.year_one.day) ? "Ratings after a year" : `Ratings at day ${i.year_one.day}`}
            value={fmtInt(i.year_one.value)}
            hint={
              nearAnniversary(i.year_one.day)
                ? "the number most teardowns leave out"
                : `our closest snapshot to its first birthday (${longDate(i.year_one.measured_on)})`
            }
            loud
          />
        )}
        <Figure label="To 100 ratings" {...milestoneText(m100)} />
        <Figure label="To 1,000 ratings" {...milestoneText(m1k)} />

        {!bare && i.pre_launch_days !== null && (
          <Figure
            label="Public before launch"
            value={fmtDays(i.pre_launch_days)}
            hint="site live before the store release"
          />
        )}
        <Figure
          label="Feature updates"
          value={String(i.feature_releases)}
          hint={
            i.median_days_between_releases ? cadence(i.median_days_between_releases) : undefined
          }
        />
        {!bare && i.growth_multiple !== null && (
          <Figure
            label="Growth, early vs recent"
            value={`${i.growth_multiple.toFixed(1)}×`}
            hint={`${Math.round(i.growth_early!)} → ${Math.round(i.growth_recent!)} ratings/month`}
          />
        )}
        {i.content_posts > 0 && (
          <Figure
            label="First blog post"
            value={i.first_content_day !== null ? `day ${i.first_content_day}` : "—"}
            hint={`after launch · ${i.content_posts} posts in all`}
          />
        )}
        {i.current_pricing.length > 0 && (
          <Figure
            label="Cheapest plan"
            value={i.current_pricing
              .map((p) => `$${p.price}${p.period === "lifetime" ? " once" : `/${PERIOD[p.period] ?? p.period}`}`)
              .join(" · ")}
            hint={
              i.price_change
                ? `${i.price_change.period} went $${i.price_change.from} → $${i.price_change.to}`
                : "their cheapest plans; later ones are in the timeline"
            }
          />
        )}
        <Figure
          label="Headline rewrites"
          value={String(i.repositionings)}
          hint="times they rewrote the homepage headline"
        />
        {i.quality && (
          <Figure
            label="Star rating"
            value={i.quality.last.value.toFixed(1)}
            hint={qualityHint(i.quality)}
          />
        )}
        {i.engagement && (
          <Figure
            label="Reviews per 1,000 installs"
            // A range, not a number: Play publishes installs as `500,000+`, so the floor would
            // overstate the rate by up to 5×.
            value={`${Math.round(i.engagement.per_1k_min)}–${Math.round(i.engagement.per_1k_max)}`}
            hint={`${fmtInt(i.engagement.reviews)} reviews, ${i.engagement.installs} Android installs, ${monthYear(i.engagement.date)}`}
          />
        )}
      </dl>
      {/* A box here used to add "growth compounds more often than it spikes". Nothing measures the
          shape of growth, so that claim was removed from the summary in the 2026-10 audit; the
          headline already says "slow for a year, then N× faster", which the readings do support. */}
    </section>
  );
}
