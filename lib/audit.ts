/**
 * Invariants — the checks that survive an app we have never seen.
 *
 * Every correctness bug this project has hit was silent: nothing threw, nothing looked malformed,
 * and the output was a plausible, confident, wrong timeline. A page's `versionHistory` belonging to
 * a different app. A milestone asserted from data that starts a decade late. A billing period read
 * from the neighbouring offer.
 *
 * Unit tests cannot catch that class, because they assert known-good values for one known app. These
 * assert *properties that must hold for any app*, and they run on every crawl — so a violation on an
 * unfamiliar target lands in the coverage report rather than in a chart someone believes.
 */

import type { Event, Metric } from "./schema.ts";
import { isNotTheSite, looksLikeChrome } from "./boilerplate.ts";

export interface Violation {
  rule: string;
  detail: string;
  /** `error` — the output is wrong. `warn` — suspicious, may be legitimate. */
  level: "error" | "warn";
}

/** The App Store opened in July 2008; nothing app-related predates it. */
const EPOCH = "2008-07-10";

/** A cumulative series may dip this much (review removals) before it means another app's data. */
const SERIES_DROP_TOLERANCE = 0.05;

/** Cumulative series that can only ever go up. */
const MONOTONIC = new Set(["ios_rating_count", "play_installs", "play_rating_count"]);

export function auditCrawl(
  events: Event[],
  metrics: Metric[],
  opts: { today?: string } = {},
): Violation[] {
  const v: Violation[] = [];
  const today = opts.today ?? new Date().toISOString().slice(0, 10);
  const push = (rule: string, detail: string, level: Violation["level"] = "error") =>
    v.push({ rule, detail, level });

  // ---- dates ----------------------------------------------------------------
  for (const e of events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date)) push("date_format", `${e.source}: "${e.date}"`);
    else if (e.date < EPOCH) push("date_before_epoch", `${e.source} ${e.date}: ${e.title}`);
    else if (e.date > today) push("date_in_future", `${e.source} ${e.date}: ${e.title}`);
  }
  for (const m of metrics) {
    if (m.date < EPOCH || m.date > today) push("metric_date_range", `${m.metric} ${m.date}`);
  }

  // ---- evidence -------------------------------------------------------------
  for (const e of events) {
    if (!/^https?:\/\//.test(e.url)) push("evidence_url", `${e.source}: "${e.url}"`);
    // A raw Wayback capture renders unstyled and broken; links must be the replay form.
    if (e.url.includes("id_/")) push("raw_capture_link", `${e.source}: ${e.url}`);
  }

  // ---- cumulative series may not fall ---------------------------------------
  const series = new Map<string, { date: string; value: number }[]>();
  for (const m of metrics) {
    if (typeof m.value !== "number") continue;
    const list = series.get(m.metric) ?? [];
    list.push({ date: m.date, value: m.value });
    series.set(m.metric, list);
  }
  for (const [name, list] of series) {
    if (!MONOTONIC.has(name)) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    for (let i = 1; i < list.length; i++) {
      if (list[i].value < list[i - 1].value) {
        // A large fall is the signature of parsing another app's page, or of mixing two crawls.
        // A small one is real: Apple removes reviews, and Tellonym's count dipped 0.4% doing so.
        const drop = (list[i - 1].value - list[i].value) / list[i - 1].value;
        push(
          "series_decreased",
          `${name} fell ${list[i - 1].value} → ${list[i].value} at ${list[i].date}`,
          drop > SERIES_DROP_TOLERANCE ? "error" : "warn",
        );
      }
    }
  }

  // ---- one product, one version family --------------------------------------
  const majors = new Set(
    events
      .map((e) => /^Version (\d+)\./.exec(e.title)?.[1])
      .filter((x): x is string => x !== undefined),
  );
  if (majors.size > 3) {
    // Regression signature: a store page embeds the version history of every app it links to.
    push("version_families", `${majors.size} distinct major versions: ${[...majors].join(", ")}`);
  }

  // ---- no duplicates --------------------------------------------------------
  const seen = new Set<string>();
  for (const e of events) {
    const key = `${e.date}|${e.source}|${e.title}`;
    if (seen.has(key)) push("duplicate_event", `${e.date} ${e.title}`, "warn");
    seen.add(key);
  }

  // ---- ordering claims ------------------------------------------------------
  const launch = events.find((e) => e.kind === "launch");
  if (launch) {
    for (const e of events) {
      if (e.source === "appstore" && e.date < launch.date) {
        push("store_event_before_launch", `${e.date}: ${e.title}`, "warn");
      }
    }
  }

  // ---- archive.org served us its own page instead of the site ---------------
  for (const e of events) {
    if (/wayback machine|internet archive|page is not available/i.test(e.title)) {
      push("archive_interstitial", `${e.date}: ${e.title}`);
    }
  }

  // ---- a source that returns nothing where it usually returns a lot ----------
  const bySource = new Map<string, number>();
  for (const e of events) bySource.set(e.source, (bySource.get(e.source) ?? 0) + 1);
  if ((bySource.get("appstore") ?? 0) > 0 && series.get("ios_rating_count") === undefined) {
    push("appstore_no_growth", "App Store events but no rating series — the JSON-LD may have moved");
  }

  // A Play page that carries an install bracket carries a review count beside it. Every reading
  // missing one meant the extractor's pattern had gone stale — which it silently was, for every
  // crawl, until the headline turned out to read `8.61K reviews` rather than a quoted integer.
  const installReadings = metrics.filter((m) => m.metric === "play_installs").length;
  if (installReadings > 1 && series.get("play_rating_count") === undefined) {
    push(
      "play_no_reviews",
      `${installReadings} install readings but no review count — the Play pattern may have moved`,
      "warn",
    );
  }

  return v;
}

/**
 * Report invariants — the same idea one layer up.
 *
 * `auditCrawl` checks the rows. This checks what a reader is *told*: that the words agree with the
 * numbers, that no claim reaches outside the window the data covers, and that nothing is credited
 * for being present when it is present everywhere. Every rule here is a class of failure a real
 * report shipped with (BeReal, 2026-10-06), stated so it holds for any app rather than patched for
 * one.
 *
 * Takes plain fields rather than `Report` so `report.ts` can call it while building one.
 */
export interface ReportFacts {
  stepCount: number;
  launchDate: string | null;
  firstReading: string | null;
  /** Every sentence the report shows as prose. */
  text: string[];
  /** The "where growth coincided" line, checked for uninformative credit. */
  coincided: string;
  /** The "what we couldn't see" line. */
  unseen: string;
  /** Share of reading intervals each channel has a move in, 0–1. */
  channelPresence: Record<string, number>;
  /** Channels named in the coincided line. */
  creditedChannels: string[];
  /** Titles of events whose text was read off the product's own website (positioning, structure). */
  siteTitles: string[];
}

/** Presence above this and a channel is background, not a candidate cause. */
export const UBIQUITOUS = 0.6;
/** A first reading this long after launch leaves the early story outside the data. */
export const LATE_READINGS_DAYS = 365;

/** Words that claim cause. The report's strongest permitted verb is "coincided". */
export const CAUSAL = /\b(caused|drove|driven by|led to|resulted in|because of|thanks to|worked|failed)\b/i;

export function auditReport(f: ReportFacts): Violation[] {
  const v: Violation[] = [];
  const push = (rule: string, detail: string, level: Violation["level"] = "error") =>
    v.push({ rule, detail, level });

  for (const t of f.text) {
    // Words must agree with numbers.
    // A count of steps can name a subset ("8 of 50 steps", "Of 8 steps with usable data") but never
    // exceed the total, and a stated total must be the total. BeReal's headline said 129 of 55.
    // "moves" is the reader's word for steps (plain-language pass, 2026-12); both are checked.
    for (const m of t.matchAll(/(\d[\d,]*) (?:recorded |measurable )?(?:steps?|moves?)\b( on record)?/g)) {
      const n = Number(m[1].replace(/,/g, ""));
      if (n > f.stepCount || (m[2] && n !== f.stepCount)) {
        push("count_mismatch", `"${m[0]}" but the report has ${f.stepCount} steps`);
      }
    }
    for (const m of t.matchAll(/(?:accelerat\w* (\d+(?:\.\d+)?)×|(\d+(?:\.\d+)?)× faster)/g)) {
      if (Number(m[1] ?? m[2]) < 1) push("direction_contradiction", `"${m[0]}" — a multiple below 1 is a slowdown`);
    }
    if (CAUSAL.test(t)) push("causal_claim", t.slice(0, 120));
  }

  // No claim about a window the data doesn't cover.
  if (f.launchDate && f.firstReading) {
    const lag = (Date.parse(f.firstReading) - Date.parse(f.launchDate)) / 86_400_000;
    if (lag > LATE_READINGS_DAYS && !/readings? (start|begin)|first snapshot|data (starts|begins)/i.test(`${f.coincided} ${f.unseen}`)) {
      push("window_unstated", `first growth reading is ${Math.round(lag)} days after launch and the answer doesn't say so`);
    }
  }

  // Nothing is credited for being present everywhere.
  for (const c of f.creditedChannels) {
    const p = f.channelPresence[c] ?? 0;
    if (p >= UBIQUITOUS) push("ubiquitous_credit", `${c} is in ${Math.round(p * 100)}% of reading intervals — coinciding with it says nothing`);
  }

  // The page's own copy, not its menu, gate or a parked-domain listing.
  for (const t of f.siteTitles) {
    if (looksLikeChrome(t)) push("chrome_as_content", t.slice(0, 120));
    if (isNotTheSite(t)) push("not_the_site", t.slice(0, 120));
  }

  return v;
}
