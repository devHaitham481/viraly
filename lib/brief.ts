/**
 * The written summary — what a crawl actually means.
 *
 * A crawl yields ~35 events and ~85 metric points, and until now a reader had to infer the lesson
 * from a table. This states it.
 *
 * **Deterministic on purpose.** Every sentence is built from data already in the database, so the
 * summary is exactly testable, costs nothing, and cannot invent a fact. A model can later turn this
 * into flowing prose (`lib/narrative.ts`), but it is given *only* these sentences to work from — it
 * writes, it does not decide what is true.
 *
 * The honesty rules from `lib/impact.ts` carry through unchanged. Most steps have no measurable
 * effect, and a summary that quietly implied causation would undo that work, so the attribution
 * sentence states what the data supports and nothing more.
 */

import type { Event, Metric } from "./schema.ts";
import type { Insights } from "./insights.ts";
import { FACTOR, type Step } from "./impact.ts";
import { YEAR_ONE_TOLERANCE_DAYS } from "./insights.ts";
import { isMaintenanceRelease, PRICING } from "./channels.ts";
import { duration, fmtInt, longDate, monthYear, plural } from "./text.ts";
import { LATE_READINGS_DAYS } from "./audit.ts";

export interface Brief {
  /** One line capturing the shape of the story. */
  headline: string;
  /** Ordered paragraphs. Sections with no data are omitted rather than padded. */
  paragraphs: string[];
  /** What the data cannot support. Always present. */
  caveat: string;
}

/**
 * Numbers are formatted `en-US` explicitly, never with the ambient locale.
 *
 * A bare `toLocaleString()` renders 2,385 as "2.385" on a German machine — wrong for English copy,
 * and in Next.js it differs between the server that renders and the browser that hydrates, which is
 * a mismatch rather than a typo. The copy is English, so the number format is too.
 */
const months = (days: number) => Math.round(days / 30.44);


const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * How a growth multiple reads, from the same threshold `lib/impact.ts` uses for a step. One rule for
 * "faster", "slower" and "about the same", so the summary can't call a halving "accelerating 0.5×".
 */
export function growthChange(multiple: number): string {
  if (multiple >= FACTOR) return `${multiple.toFixed(1)}× faster`;
  if (multiple <= 1 / FACTOR) {
    if (multiple >= 0.45) return "about half as fast";
    if (multiple < 0.45) return "less than half as fast";
  }
  return "about the same pace";
}

/**
 * "snapshots are about 6 weeks apart" — the measured resolution, never a hard-coded "two months".
 *
 * Plain words throughout the report (2026-12): a *snapshot* is an archived store page carrying a
 * ratings count; a *move* is something they did. "Reading", "step" and "measurable" were ours, not
 * the reader's.
 */
export function readingSpacing(days: number | null): string {
  return days === null ? "our snapshots are sparse" : `our snapshots are about ${duration(days)} apart`;
}

/** "roughly every 8 weeks" reads better than "a median of 57 days". */
function cadence(medianDays: number): string {
  if (medianDays <= 10) return "roughly weekly";
  if (medianDays <= 24) return "roughly every two weeks";
  if (medianDays <= 45) return "roughly monthly";
  if (medianDays <= 75) return `roughly every ${Math.round(medianDays / 7)} weeks`;
  return `roughly every ${months(medianDays)} months`;
}

export function buildBrief(
  name: string,
  events: Event[],
  metrics: Metric[],
  insights: Insights,
  steps: Step[],
): Brief {
  const paragraphs: string[] = [];
  const evs = [...events].sort((a, b) => a.date.localeCompare(b.date));

  // ---- how long before they launched -------------------------------------
  if (insights.pre_launch_days !== null && insights.launch_date) {
    // Name the trace the span was actually measured from — it used to say "the domain was
    // registered X" while measuring from an older archived page.
    const anchor = evs.find(
      (e) => (e.source === "rdap" || e.source === "wayback") && e.by_founder &&
        daysBetween(e.date, insights.launch_date!) === insights.pre_launch_days,
    );
    const from = anchor?.source === "rdap"
      ? `the domain was registered on ${longDate(anchor.date)}`
      : anchor ? `the website first shows up on ${longDate(anchor.date)}` : "the website was already live";
    paragraphs.push(
      `${name} was public for ${duration(insights.pre_launch_days)} before the app came out: ` +
        `${from}, and the app launched on ${longDate(insights.launch_date)}.`,
    );
  }

  // ---- what the readings cover -------------------------------------------------
  const lag = insights.launch_date && insights.observed_from
    ? daysBetween(insights.launch_date, insights.observed_from.date)
    : null;
  if (lag !== null && lag > LATE_READINGS_DAYS) {
    paragraphs.push(
      `Our first snapshot of its ratings is from ${monthYear(insights.observed_from!.date)}, ` +
        `${duration(lag)} after launch, when it already had ${fmtInt(insights.observed_from!.value)}. ` +
        `How it grew before that is outside what we can see.`,
    );
  }

  // ---- the first year ------------------------------------------------------
  const m1k = insights.milestones.find((m) => m.ratings === 1_000);
  if (insights.year_one) {
    // `computeInsights` only sets this within YEAR_ONE_TOLERANCE_DAYS of day 365.
    const { value, day } = insights.year_one;
    const near = Math.abs(day - 365) <= 30;
    let s = near
      ? `One year in, it had ${fmtInt(value)} ratings.`
      : `At day ${day} it had ${fmtInt(value)} ratings (the closest snapshot we have to its first birthday).`;
    if (m1k?.days_min !== null && m1k?.days_max !== undefined && m1k?.days_max !== null) {
      s += ` It passed 1,000 ratings somewhere between month ${months(m1k.days_min!)} and month ${months(m1k.days_max)}.`;
    }
    paragraphs.push(s);
  }

  // ---- shipping ------------------------------------------------------------
  if (insights.feature_releases > 0 && insights.median_days_between_releases) {
    // Stock notes ("bug fixes", "busy behind the scenes") announce nothing.
    const notable = evs.filter((e) => /^Version [\d.]+: /.test(e.title) && !isMaintenanceRelease(e)).length;
    paragraphs.push(
      `They shipped ${plural(insights.feature_releases, "feature update")}, ` +
        `${cadence(insights.median_days_between_releases)}.` +
        (notable
          ? ` ${notable === insights.feature_releases ? "Every one" : fmtInt(notable)} said what was new` +
            (notable < insights.feature_releases ? `; the rest said nothing beyond "bug fixes", or nothing at all.` : ".")
          : ` None of their notes said more than "bug fixes".`),
    );
  }

  // ---- money ---------------------------------------------------------------
  const pricing = evs.filter((e) => PRICING.test(e.title));
  const firstPricing = pricing.find((e) => / — /.test(e.title));
  const priceMoves = pricing.filter((e) => /^(Added plan|Price changed|Retired plan|Removed plan)/.test(e.title));
  if (firstPricing || insights.current_pricing.length) {
    const plans = insights.current_pricing
      .map((p) => `$${p.price}${p.period === "lifetime" ? " lifetime" : `/${p.period}`}`)
      .join(", ");
    const opening = firstPricing
      ? `Their pricing first shows up on ${longDate(firstPricing.date)}, with ${firstPricing.title.replace(/^\w+ — /, "")}.`
      : "";
    // Repeating an identical plan list as "now" reads as a second fact when it is the same one.
    const today = plans && !opening.includes(plans) ? ` The cheapest plans now: ${plans}.` : "";
    const moves = priceMoves.length
      ? ` It changed ${priceMoves.length === 1 ? "once more" : `${fmtInt(priceMoves.length)} more times`} after that.`
      : " It hasn't changed since.";
    paragraphs.push(`${opening}${today}${moves}`.trim());
  }

  // ---- positioning ---------------------------------------------------------
  if (insights.repositionings > 0) {
    const last = [...evs].reverse().find((e) => e.title.startsWith("Positioning changed"));
    paragraphs.push(
      `They rewrote their homepage headline ${insights.repositionings === 1 ? "once" : `${fmtInt(insights.repositionings)} times`}.` +
        (last ? ` The latest: ${last.title.replace(/^Positioning changed to: /, "")}.` : ""),
    );
  }

  // ---- distribution --------------------------------------------------------
  const content = evs.filter((e) => e.kind === "own_content" && e.source === "blog");
  const press = evs.filter((e) => e.kind === "earned_media" && e.source === "podcast");
  const outside = evs.filter((e) => !e.by_founder && e.kind === "mention");
  const dist: string[] = [];
  if (content.length) {
    const years = new Set(content.map((e) => e.date.slice(0, 4)));
    dist.push(
      `${plural(content.length, "blog post")}` +
        (years.size === 1 ? `, all in ${[...years][0]}` : ` over ${years.size} years`),
    );
  }
  if (press.length) dist.push(plural(press.length, "podcast appearance"));
  if (outside.length) dist.push(`${plural(outside.length, "mention")} by someone else`);
  if (dist.length) {
    paragraphs.push(`What we can see of their marketing: ${dist.join("; ")}.`);
  }

  // ---- what they tried and dropped -----------------------------------------
  // The only part of the record that shows a retreat. Everything else a team publishes about
  // itself is a thing that worked.
  const removed = evs
    .map((e) => (e.source === "structure" ? /^Published (\S+) — since removed/.exec(e.title) : null))
    .filter((m): m is RegExpExecArray => m !== null);
  if (removed.length) {
    paragraphs.push(
      `They took down ${plural(removed.length, "page")}: ${removed.map((m) => m[1]).join(", ")}. ` +
        `The archive still has ${removed.length === 1 ? "it" : "them"}; the live site says 404.`,
    );
  }

  // ---- quality under scale -------------------------------------------------
  // The finding is the pairing: a rating average alone is a vanity number, and a rating count alone
  // says nothing about whether the product survived the users it gained.
  if (insights.quality) {
    const q = insights.quality;
    const scaled =
      q.scale_from !== null && q.scale_to !== null && q.scale_to > q.scale_from * 2
        ? ` while the number of ratings grew from ${fmtInt(q.scale_from)} to ${fmtInt(q.scale_to)}`
        : "";
    const verb =
      q.verdict === "held"
        ? `stayed at ${q.last.value}`
        : q.verdict === "improved"
          ? `went up from ${q.first.value} to ${q.last.value}`
          : `dropped from ${q.first.value} to ${q.last.value}`;
    paragraphs.push(`Their App Store star rating ${verb}${scaled}.`);
  }

  // ---- how many users ever say anything -------------------------------------
  if (insights.engagement) {
    const e = insights.engagement;
    paragraphs.push(
      `On Android, somewhere between ${Math.round(e.per_1k_min)} and ${Math.round(e.per_1k_max)} of every ` +
        `1,000 people who installed it left a review (${fmtInt(e.reviews)} reviews, ${e.installs} installs — ` +
        `a range, because Google Play only shows installs in brackets).`,
    );
  }

  // ---- growth shape --------------------------------------------------------
  if (insights.growth_multiple !== null && insights.growth_early !== null && insights.growth_recent !== null && insights.growth_windows) {
    // Dated windows, because "early" means early in our readings — years into the app's life when
    // the archive starts late.
    const { early, recent } = insights.growth_windows;
    paragraphs.push(
      `They went from about ${fmtInt(insights.growth_early)} new ratings a month ` +
        `(${monthYear(early.from)}–${monthYear(early.to)}) to about ${fmtInt(insights.growth_recent)} ` +
        `(${monthYear(recent.from)}–${monthYear(recent.to)}): ${growthChange(insights.growth_multiple)}.`,
    );
  }

  // ---- what the data will and will not support -----------------------------
  const measurable = steps.filter((s) => s.impact.verdict !== "unknown");
  const moved = measurable.filter((s) => s.impact.verdict === "accelerated");
  const spacing = readingSpacing(insights.reading_spacing_days);
  const caveat =
    measurable.length === 0
      ? `We can't link any move to a change in growth: ${spacing}, and no move has one close enough on both sides.`
      : moved.length === 0
        ? `We could check ${fmtInt(measurable.length)} of ${plural(steps.length, "move")} against growth, and ` +
          `none was followed by faster growth. That doesn't mean they didn't help — only that no jump ` +
          `shows up right after them.`
        : `We could check only ${fmtInt(measurable.length)} of ${plural(steps.length, "move")} against growth, and ` +
          `${moved.length === 1 ? "1 was" : `${moved.length} were`} followed by faster growth. That's timing, ` +
          `not proof: ${spacing}, so moves closer together than that blur into one.`;

  // ---- headline ------------------------------------------------------------
  // Every clause is checked against the window it speaks for: "slow for a year" needs readings from
  // the first year, and a growth multiple from readings that start years late is about that period.
  const m = insights.growth_multiple;
  const quiet =
    lag !== null && lag > LATE_READINGS_DAYS
      ? `Our data starts ${duration(lag)} after launch, at ${fmtInt(insights.observed_from!.value)} ratings`
      : insights.year_one && m !== null && m > 3
        ? `Slow for a year, then ${m.toFixed(0)}× faster`
        : m !== null && (m >= FACTOR || m <= 1 / FACTOR)
          ? `Growing ${growthChange(m)} lately`
          : plural(steps.length, "move") + " on record";
  const headline =
    insights.pre_launch_days !== null
      ? `${duration(insights.pre_launch_days)} in public before launch. ${quiet}.`
      : `${quiet}.`;

  return { headline, paragraphs, caveat };
}
