/**
 * What each step did to growth.
 *
 * A list of things that happened is not what a founder needs. They need "they shipped widgets at
 * 40 ratings and nothing changed" versus "they shipped widgets and velocity tripled" — the second
 * is a lesson, the first is trivia, and a timeline that cannot tell them apart is decoration.
 *
 * **The measurement is usually impossible, and saying so is the feature.** Archived store captures
 * land roughly every two months, so most events have no reading close enough on either side to
 * compare. Reporting a verdict anyway is the exact failure this codebase keeps having to fix — the
 * confident number derived from data that cannot support it. `unknown` is the common, correct answer.
 */

import type { Event, Metric } from "./schema.ts";
import { roleOf } from "./channels.ts";

/** How far either side of an event we will look for readings. */
const WINDOW_DAYS = 120;
/** Below this, month-to-month noise swamps any real change. */
const MIN_BASELINE = 2;
/** A change smaller than this is not distinguishable from sampling noise. */
export const FACTOR = 1.6;

export type Verdict = "accelerated" | "slowed" | "steady" | "unknown";

export interface Impact {
  /** Ratings at the time of the event — where they were when they did this. */
  ratings_at: number | null;
  velocity_before: number | null;
  velocity_after: number | null;
  verdict: Verdict;
  /** Why the verdict is `unknown`, so the gap is legible rather than blank. */
  reason?: string;
}

export type TimelineEntry = Event & { impact: Impact };

/** Events close enough together that the growth data cannot tell them apart. */
export interface Step {
  /** Date of the first event in the group. */
  date: string;
  /** True when every event in the group is dated inexactly. */
  approximate: boolean;
  events: Event[];
  impact: Impact;
}

/**
 * Events this close always share a step, readings or not. Measured from the step's first event, so
 * a run of events a week apart can't chain a step across months.
 *
 * Beyond it, two events are indistinguishable exactly when **the same readings sit either side of
 * them** — `impactOf` would compare the same before-window with the same after-window, so showing
 * both is one measurement shown twice. HabitKit's 1.3.0 and 1.4.0 (28 days apart, the same captures
 * around both) each reported "8 → 4/mo" as if confirming each other. A reading between two events
 * makes them separately measurable — the Oct 29 post and 1.10.0 (Nov 26) have the Nov 17 capture
 * between them. Only a window that can produce a verdict merges: events in a hole in the archive
 * have no measurement to repeat, and folding them would turn a year of moves into one row.
 */
const CLUSTER_DAYS = 14;

const toTime = (d: string) => Date.parse(`${d}T00:00:00Z`);
const days = (a: string, b: string) => (toTime(b) - toTime(a)) / 86_400_000;

/** Whole days between two ISO dates. The timeline draws elapsed time with it. */
export const daysBetween = (a: string, b: string) => Math.round(days(a, b));

/**
 * Below this, a gap between steps is just the ordinary spacing between two things a team did.
 *
 * Above it, the silence is itself the finding. Archived captures land roughly every two months, so
 * the threshold sits a little wider than the sampling interval — otherwise every normal stretch of
 * timeline grows a marker and the real quiet periods stop standing out. Same reasoning as
 * `CLUSTER_DAYS`, at the other end of the scale.
 */
export const GAP_DAYS = 75;

/**
 * How to label a stretch of timeline with nothing on it.
 *
 * "Nothing recorded", never "nothing happened". A gap may be a quiet period or it may be a hole in
 * what the archive kept, and only the coverage report can tell them apart — so the timeline must
 * not quietly assert the first. Returns `null` when the gap is unremarkable.
 */
export function gapLabel(gapDays: number): string | null {
  if (gapDays < GAP_DAYS) return null;
  const months = Math.round(gapDays / 30.44);
  const span =
    months >= 24 ? `${Math.round(months / 12)} years` : months === 1 ? "1 month" : `${months} months`;
  return `${span} \u2014 nothing recorded`;
}

interface Reading {
  date: string;
  value: number;
}

/** Ratings per month across a run of readings, or null if fewer than two. */
function velocity(readings: Reading[]): number | null {
  if (readings.length < 2) return null;
  const span = days(readings[0].date, readings.at(-1)!.date);
  if (span <= 0) return null;
  return ((readings.at(-1)!.value - readings[0].value) / span) * 30;
}

/** The readings `impactOf` compares on each side of a date. */
function windows(date: string, readings: Reading[]): { before: Reading[]; after: Reading[] } {
  return {
    before: readings.filter((r) => { const d = days(r.date, date); return d >= 0 && d <= WINDOW_DAYS; }),
    after: readings.filter((r) => { const d = days(date, r.date); return d >= 0 && d <= WINDOW_DAYS; }),
  };
}

/** Identifies the measurement a date would get, or null when its windows can't produce a verdict. */
function measurement(date: string, readings: Reading[]): string | null {
  const { before, after } = windows(date, readings);
  if (before.length < 2 || after.length < 2) return null;
  return `${before.map((r) => r.date).join(",")}|${after.map((r) => r.date).join(",")}`;
}

export function impactOf(event: Event, readings: Reading[]): Impact {
  if (readings.length === 0) {
    return { ratings_at: null, velocity_before: null, velocity_after: null, verdict: "unknown",
             reason: "no growth data at all" };
  }

  // Nearest reading in either direction — context, not a claim about the exact day.
  const nearest = readings.reduce((best, r) =>
    Math.abs(days(event.date, r.date)) < Math.abs(days(event.date, best.date)) ? r : best,
  );
  const ratingsAt = Math.abs(days(event.date, nearest.date)) <= WINDOW_DAYS ? nearest.value : null;

  const { before, after } = windows(event.date, readings);

  const vBefore = velocity(before);
  const vAfter = velocity(after);

  if (vBefore === null || vAfter === null) {
    return {
      ratings_at: ratingsAt, velocity_before: vBefore, velocity_after: vAfter, verdict: "unknown",
      // The archive is sparse; this is the normal case, not an error.
      reason: `no snapshot within ${Math.round(WINDOW_DAYS / 30)} months on both sides`,
    };
  }

  if (vBefore < MIN_BASELINE) {
    return {
      ratings_at: ratingsAt, velocity_before: vBefore, velocity_after: vAfter, verdict: "unknown",
      reason: "too few ratings before this to compare",
    };
  }

  const ratio = vAfter / vBefore;
  const verdict: Verdict = ratio >= FACTOR ? "accelerated" : ratio <= 1 / FACTOR ? "slowed" : "steady";
  return { ratings_at: ratingsAt, velocity_before: vBefore, velocity_after: vAfter, verdict };
}

/**
 * The events a timeline is made of, in date order — everything except outcomes.
 *
 * A threshold crossing ("Play installs passed 100,000+") is growth, not a move. Measured "around"
 * itself it always reads as a pickup, so it would manufacture exactly the kind of finding this file
 * exists to refuse. Outcomes stay in `events` for the growth chart to mark; they never become steps.
 */
function actions(events: Event[]): Event[] {
  return events.filter((e) => roleOf(e) !== "outcome").sort((a, b) => a.date.localeCompare(b.date));
}

export function buildTimeline(events: Event[], metrics: Metric[]): TimelineEntry[] {
  const readings: Reading[] = metrics
    .filter((m) => m.metric === "ios_rating_count" && typeof m.value === "number")
    .map((m) => ({ date: m.date, value: m.value as number }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return actions(events)
    .map((e) => ({ ...e, impact: impactOf(e, readings) }));
}

/**
 * Collapse the timeline into steps, grouping events the growth data cannot separate.
 *
 * Impact is computed once per group, at its first event, because computing it per event would repeat
 * one finding as many times as there are events near it.
 */
export function buildSteps(events: Event[], metrics: Metric[]): Step[] {
  const readings: Reading[] = metrics
    .filter((m) => m.metric === "ios_rating_count" && typeof m.value === "number")
    .map((m) => ({ date: m.date, value: m.value as number }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const sorted = actions(events);
  const steps: Step[] = [];

  for (const e of sorted) {
    const open = steps[steps.length - 1];
    const last = open?.events.at(-1);
    const same = last ? measurement(last.date, readings) : null;
    if (open && last && (days(open.date, e.date) <= CLUSTER_DAYS || (same !== null && same === measurement(e.date, readings)))) {
      open.events.push(e);
      open.approximate &&= !e.date_exact;
      continue;
    }
    steps.push({
      date: e.date,
      approximate: !e.date_exact,
      events: [e],
      impact: impactOf(e, readings),
    });
  }

  // A step made only of background (a domain registration) stays on the timeline as an anchor, but
  // it pulled no lever, so it gets no reading — otherwise it could be "credited" with growth.
  for (const s of steps) {
    if (s.events.every((e) => roleOf(e) === "context")) {
      s.impact = { ...s.impact, velocity_before: null, velocity_after: null, verdict: "unknown", reason: "background, not something they did" };
    }
  }
  return steps;
}

/** One-line summary of what the whole timeline supports, for the top of the page. */
export function attributionSummary(steps: { impact: Impact }[], spacing = "our snapshots are sparse"): string {
  const measurable = steps.filter((e) => e.impact.verdict !== "unknown");
  const moved = measurable.filter((e) => e.impact.verdict === "accelerated");

  if (measurable.length === 0) {
    return `We can't tie any of these moves to a change in growth: ${spacing}.`;
  }
  if (moved.length === 0) {
    return `None of the ${measurable.length} move${measurable.length === 1 ? "" : "s"} we could check was followed by faster growth.`;
  }
  return `${moved.length} of the ${measurable.length} moves we could check ${moved.length === 1 ? "was" : "were"} followed by faster growth. That's timing, not proof: ${spacing}.`;
}
