/**
 * The report — one object, built from one crawl.
 *
 * Until now the landing page and the live crawl each assembled brief, steps, insights and coverage
 * on their own, so there was no single thing that *was* the report: nothing to snapshot, version,
 * publish or diff. This is that thing (`ARCHITECTURE.md` §5, `REPORT.md` §4).
 *
 * Pure: rows in, report out, no fetching and no clock. Rebuilding from the same rows gives the same
 * report, which is what lets a change to the reading logic be re-applied to every stored crawl
 * without recrawling anything — bump `REPORT_VERSION` and rebuild.
 */

import type { AppIdentity, Coverage, Event, Metric, SourceId } from "./schema.ts";
import { computeInsights, type Insights } from "./insights.ts";
import { attributionSummary, buildSteps, type Step, type Verdict } from "./impact.ts";
import { buildBrief, type Brief } from "./brief.ts";
import { auditCrawl, auditReport, UBIQUITOUS, LATE_READINGS_DAYS, type Violation } from "./audit.ts";
import { capitalize, duration, monthYear } from "./text.ts";
import { readingSpacing } from "./brief.ts";
import { CHANNELS, channelOf, inSentence, oneMove, roleOf, type Channel } from "./channels.ts";
import { sourceById } from "./sources/registry.ts";

/** Bump when a change to the reading logic should rebuild every stored report. */
export const REPORT_VERSION = 1;

export interface ReportInput {
  app: AppIdentity;
  events: Event[];
  metrics: Metric[];
  coverage: Coverage[];
}

/**
 * Whether anything that can see a channel actually ran.
 *
 * `yes` — every source that can see it answered. `partial` — some did. `no` — none did, or none
 * exists. A channel with no events and `looked: "no"` means *we don't know*, which is a different
 * fact from `looked: "yes"` and nothing found — and the report must never let the first read as the
 * second.
 */
export type Looked = "yes" | "partial" | "no";

export interface ChannelRow {
  channel: Channel;
  label: string;
  /** Moves on this channel by the product's own side. */
  theirs: number;
  /** Things other people did on this channel: mentions, podcasts, press. */
  world: number;
  first: string | null;
  last: string | null;
  /** Steps touching this channel, by verdict. Steps, not events, so one reading is counted once. */
  verdicts: Record<Verdict, number>;
  /** Of the measured steps, how many also touched another channel — the reading can't split them. */
  shared: number;
  looked: Looked;
  /** Sources that could see this channel and didn't answer, with the reason. */
  unseen: { source: SourceId; why: string }[];
  /**
   * Share of reading-to-reading intervals with at least one of this channel's moves in them. At or
   * above `UBIQUITOUS` it is background — a weekly shipper has a release beside every reading — and
   * coinciding with it says nothing.
   *
   * Counted over intervals, not steps: a share of steps counts every unmeasurable release as a step
   * of its own, so it rose and fell with how steps were grouped. HabitKit's product moves read 65%,
   * then 59%, across one clustering change, straddling the cutoff; by interval they are 40%.
   */
  presence: number;
  /** Strength of evidence, which is also the playbook's sort order. */
  group: PlaybookGroup;
}

/**
 * The five things a channel row can honestly say, strongest first. Stored on the row rather than
 * recomputed by the page, so the client bundle never needs this module (which pulls in the registry).
 */
export type PlaybookGroup = "pickup" | "measured" | "unmeasured" | "nothing_found" | "not_looked";
export const PLAYBOOK_GROUPS: PlaybookGroup[] = ["pickup", "measured", "unmeasured", "nothing_found", "not_looked"];

export interface Report {
  version: number;
  /** The day the underlying crawl was taken. Shown, so nothing implies the numbers are live. */
  as_of: string;
  app: AppIdentity;
  /** The question, answered in three lines (`REPORT.md` §4.2). */
  answer: { shape: string; coincided: string; unseen: string };
  /** One row per channel, ordered by strength of evidence (`REPORT.md` §4.3). */
  playbook: ChannelRow[];
  /** What the growth chart is drawn from, stated in words — generated from what was plotted. */
  basis: string;
  /** The 4–6 steps worth reading first, chosen by rule (`REPORT.md` §4.5). */
  moments: Step[];
  steps: Step[];
  events: Event[];
  metrics: Metric[];
  insights: Insights;
  brief: Brief;
  attribution: string;
  coverage: Coverage[];
  /** Crawl and report invariants together. See `lib/audit.ts`. */
  violations: Violation[];
  /**
   * Rules this report broke at `error` level. Non-empty means the summarising sections — answer,
   * playbook, moments, benchmarks — must not be shown: they would state, with full confidence,
   * something the checks have already shown to be wrong. The evidence underneath still renders.
   */
  withheld: string[];
}

/** Coverage statuses that mean the source looked — whether or not it found anything. */
const ANSWERED = new Set<Coverage["status"]>(["ok", "partial", "empty"]);


const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86_400_000;

/** "a, b and c" — English list, no Oxford comma, matching the rest of the copy. */
function list(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** The channels a step touched. Context and outcomes pull no lever, so they never count. */
function channelsOf(step: Step): Set<Channel> {
  return new Set(step.events.filter((e) => roleOf(e) === "action").map(channelOf));
}

const measured = (s: Step) => s.impact.verdict !== "unknown";

function looked(channel: Channel, coverage: Coverage[]): Pick<ChannelRow, "looked" | "unseen"> {
  const sources = CHANNELS[channel].sources;
  const unseen: ChannelRow["unseen"] = [];
  for (const source of sources) {
    const row = coverage.find((c) => c.source === source);
    if (row && ANSWERED.has(row.status)) continue;
    // "No collector yet" and "it ran and failed" are different gaps with different fixes.
    const why = row
      ? `${row.status}${row.note ? `: ${row.note}` : ""}`
      : sourceById(source) ? "not run" : "no collector yet";
    unseen.push({ source, why });
  }
  const answered = sources.length - unseen.length;
  return {
    looked: answered === 0 ? "no" : unseen.length === 0 ? "yes" : "partial",
    unseen,
  };
}

/**
 * Evidence tiers, strongest first. Never alphabetical, never by volume: a channel with one measured
 * pickup outranks one with forty unmeasurable releases.
 */
function groupOf(r: Omit<ChannelRow, "group">): PlaybookGroup {
  // A pickup has to be the channel's dominant reading, and the channel has to be rare enough for
  // coincidence to mean something. One pickup against three slowdowns is not "picked up around".
  if (r.verdicts.accelerated > r.verdicts.slowed && r.presence < UBIQUITOUS) return "pickup";
  if (r.verdicts.steady + r.verdicts.slowed > 0) return "measured";
  if (r.theirs + r.world > 0) return "unmeasured";
  if (r.looked !== "no") return "nothing_found";
  return "not_looked";
}

export function buildPlaybook(events: Event[], steps: Step[], coverage: Coverage[], metrics: Metric[] = []): ChannelRow[] {
  const readings = metrics.filter((m) => m.metric === "ios_rating_count").map((m) => m.date).sort();
  const intervals = readings.slice(1).map((to, i) => ({ from: readings[i], to })).filter((iv) => iv.from < iv.to);
  const order = Object.keys(CHANNELS) as Channel[];
  const rows = order.map((channel): ChannelRow => {
    const row = rowFor(channel);
    return { ...row, group: groupOf(row) };
  });
  const rank = (r: ChannelRow) => PLAYBOOK_GROUPS.indexOf(r.group);
  // Within a group, by evidence: net pickups, then how many readings there are at all, then the rarer
  // channel — coinciding with a move that is seldom made says more than with one that is always
  // there. Falls back to CHANNELS order so equal rows stay stable.
  const net = (r: ChannelRow) => r.verdicts.accelerated - r.verdicts.slowed;
  const readingCount = (r: ChannelRow) => r.verdicts.accelerated + r.verdicts.steady + r.verdicts.slowed;
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => rank(a.r) - rank(b.r) || net(b.r) - net(a.r) || readingCount(b.r) - readingCount(a.r) || a.r.presence - b.r.presence || a.i - b.i)
    .map(({ r }) => r);

  function rowFor(channel: Channel): Omit<ChannelRow, "group"> {
    const evs = events
      .filter((e) => roleOf(e) === "action" && channelOf(e) === channel)
      .sort((a, b) => a.date.localeCompare(b.date));
    const verdicts: Record<Verdict, number> = { accelerated: 0, steady: 0, slowed: 0, unknown: 0 };
    let shared = 0;
    for (const s of steps) {
      const chs = channelsOf(s);
      if (!chs.has(channel)) continue;
      verdicts[s.impact.verdict]++;
      if (measured(s) && chs.size > 1) shared++;
    }
    return {
      channel,
      label: CHANNELS[channel].label,
      theirs: evs.filter((e) => e.by_founder).length,
      world: evs.filter((e) => !e.by_founder).length,
      first: evs[0]?.date ?? null,
      last: evs.at(-1)?.date ?? null,
      verdicts,
      shared,
      presence: intervals.length
        ? intervals.filter((iv) => evs.some((e) => e.date >= iv.from && e.date < iv.to)).length / intervals.length
        : 0,
      ...looked(channel, coverage),
    };
  }
}

/** Which channels a step's coincidence can honestly be attributed to, and which are background. */
function splitChannels(s: Step, presence: Record<string, number>) {
  const all = [...channelsOf(s)];
  return {
    informative: all.filter((c) => (presence[c] ?? 0) < UBIQUITOUS),
    background: all.filter((c) => (presence[c] ?? 0) >= UBIQUITOUS),
  };
}

const lower = inSentence;
const pct = (p: number) => `${Math.round(p * 100)}%`;

/**
 * "Where growth coincided." Returns the line and the channels it credits, so `auditReport` checks
 * the claim actually made rather than re-deriving it.
 *
 * A channel present in most steps is never credited: BeReal ships weekly, so a release sits beside
 * every reading and its one pickup was "alongside a product move" by construction.
 */
export function coincidedLine(steps: Step[], presence: Record<string, number>): { text: string; credited: Channel[] } {
  const n = steps.filter(measured).length;
  const ups = steps.filter((s) => s.impact.verdict === "accelerated" && channelsOf(s).size > 0);

  if (n === 0) {
    return { text: "We can't tie any move to a change in growth: no move has a snapshot close enough on both sides.", credited: [] };
  }
  if (ups.length === 0) {
    const which = n === 1 ? "The one move we could check wasn't" : `None of the ${n} moves we could check was`;
    return { text: `${which} followed by faster growth.`, credited: [] };
  }

  const credited = new Set<Channel>();
  const background = new Set<Channel>();
  const parts = ups.map((s) => {
    const { informative, background: bg } = splitChannels(s, presence);
    informative.forEach((c) => credited.add(c));
    bg.forEach((c) => background.add(c));
    return { when: monthYear(s.date), informative };
  });
  // A move they make between almost every pair of snapshots is always "right before" a change, so
  // being there says nothing. Said once, in plain words.
  const bgNote = background.size
    ? [...background]
        .map((c) => ` ${capitalize(oneMove(c))} lands between almost every pair of snapshots (${pct(presence[c])}), so one being nearby means little.`)
        .join("")
    : "";
  const what = (cs: Channel[]) => list(cs.map(oneMove));

  if (parts.length === 1) {
    const [{ when, informative }] = parts;
    if (informative.length === 0) {
      return {
        text: `Ratings grew faster after ${when}, but the only thing nearby was something they do all the time — so it tells us nothing.${bgNote}`,
        credited: [],
      };
    }
    const tail = informative.length > 1 ? " — too close together to tell apart" : "";
    return { text: `Ratings grew faster right after ${what(informative)} in ${when}${tail}.${bgNote}`, credited: [...credited] };
  }
  return {
    text: `Ratings grew faster right after ${ups.length} of the ${n} moves we could check: ${list(parts
      .map((p) => `${p.informative.length ? what(p.informative) : "routine activity"} in ${p.when}`))}.${bgNote}`,
    credited: [...credited],
  };
}

function unseenLine(steps: Step[], playbook: ChannelRow[], window: { first: string; lag: number } | null): string {
  const n = steps.filter(measured).length;
  // The window comes first: when readings start years after launch, everything else is about a
  // late chapter of the app's life, and a reader has to know that before anything below.
  const head = [
    window && window.lag > LATE_READINGS_DAYS
      ? `Our first snapshot is from ${monthYear(window.first)}, ${duration(window.lag)} after launch — how it grew before that is outside our data.`
      : "",
    `We could check ${n} of ${steps.length} moves against growth; the rest had no snapshot close enough.`,
  ].filter(Boolean);
  // Two different gaps. Channels nothing public can show (creator deals, TikTok, DMs) are said once,
  // as a count with the ones founders name most; channels we *could* see but didn't this time are
  // named in full, because those are ours to fix.
  const notLooked = playbook.filter((r) => r.looked === "no");
  const blind = notLooked.filter((r) => CHANNELS[r.channel].sources.length === 0);
  const missed = notLooked.filter((r) => CHANNELS[r.channel].sources.length > 0).map((r) => inSentence(r.channel));
  const part = playbook.filter((r) => r.looked === "partial").map((r) => inSentence(r.channel));
  const named = BIG_BLIND.filter((c) => blind.some((r) => r.channel === c)).map(inSentence);
  const tail = [
    blind.length
      ? `${blind.length} channels can't be seen from public data${named.length ? `, including ${list(named)}` : ""}.`
      : "",
    missed.length ? `We didn't check ${list(missed)} this time.` : "",
    part.length ? `We only partly checked ${list(part)}.` : "",
  ].filter(Boolean);
  return [...head, ...tail].join(" ");
}

/** The invisible channels founders credit most often (Distribution Map, 2026) — named, not just counted. */
const BIG_BLIND: Channel[] = ["short_videos", "paid_creators", "meta_ads"];

/** "about 6 weeks apart" — the sampling density, said the way a reader would. */
function spacing(dates: string[]): string | null {
  if (dates.length < 2) return null;
  const gaps = dates.slice(1).map((d, i) => days(dates[i], d)).sort((a, b) => a - b);
  const median = gaps[Math.floor(gaps.length / 2)];
  return median < 10 ? "a few days apart" : `about ${duration(median)} apart`;
}

export function buildBasis(metrics: Metric[]): string {
  const series = (key: string) =>
    metrics.filter((m) => m.metric === key).map((m) => m.date).sort();
  const ios = series("ios_rating_count");
  const play = series("play_installs");

  if (!ios.length && !play.length) return "We found no growth snapshots, so we can't check any move against growth.";
  const gap = spacing(ios);
  const line = ios.length
    ? `The line is App Store ratings: ${ios.length} snapshot${ios.length === 1 ? "" : "s"}${gap ? `, ${gap}` : ""}`
    : "There is no App Store ratings line";
  const playPart = play.length ? `, plus ${play.length} Google Play install range${play.length === 1 ? "" : "s"}` : "";
  return `${line}${playPart}. Ratings aren't users, but they rise with them.`;
}

const MAX_MOMENTS = 6;

/**
 * The steps worth reading first, chosen by rule so the selection is testable and can't flatter the
 * story: the store launch always, then the largest measured changes, then the first pricing *change*,
 * then repositionings.
 *
 * Ranked by size, not date — filling the cap oldest-first left a dense app with six early steps and
 * no launch. A first-readable pricing state ("Freemium — 3 plans") is when the archive could first
 * read the catalogue, not a move, so it never qualifies.
 */
export function pickMoments(steps: Step[]): Step[] {
  const has = (s: Step, p: (e: Event) => boolean) => s.events.some(p);
  const size = (s: Step) => {
    const { velocity_before: b, velocity_after: a } = s.impact;
    return b && a && b > 0 && a > 0 ? Math.abs(Math.log(a / b)) : 0;
  };
  const firstPricing = steps.find((s) =>
    has(s, (e) => channelOf(e) === "pricing" && roleOf(e) === "action" && !/ — /.test(e.title)),
  );
  const ranked: Step[][] = [
    steps.filter((s) => has(s, (e) => e.kind === "launch" && e.source === "itunes")),
    steps
      .filter((s) => s.impact.verdict === "accelerated" || s.impact.verdict === "slowed")
      .sort((a, b) => size(b) - size(a)),
    firstPricing ? [firstPricing] : [],
    steps.filter((s) => has(s, (e) => e.source === "wayback" && e.title.startsWith("Positioning changed"))),
  ];
  const picked: Step[] = [];
  for (const group of ranked) {
    for (const s of group) {
      if (picked.length >= MAX_MOMENTS) break;
      if (!picked.includes(s)) picked.push(s);
    }
  }
  return picked.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * One event per release. iTunes reports the current version and so does the archived store page;
 * as two events under two sources the duplicate check (keyed by source) never saw it, and the
 * release counted twice. The store page's entry wins — it carries the notes.
 */
function dedupeReleases(events: Event[]): Event[] {
  const version = (e: Event) => /^Version (\S+?):? /.exec(`${e.title} `)?.[1];
  const fromStore = new Set(events.filter((e) => e.source === "appstore").map(version).filter(Boolean));
  return events.filter((e) => !(e.source === "itunes" && version(e) && fromStore.has(version(e))));
}

export function buildReport(input: ReportInput, opts: { as_of: string }): Report {
  const events = dedupeReleases(input.events).sort((a, b) => a.date.localeCompare(b.date));
  const metrics = [...input.metrics].sort((a, b) => a.date.localeCompare(b.date));
  const steps = buildSteps(events, metrics);
  const insights = computeInsights(events, metrics);
  const brief = buildBrief(input.app.name, events, metrics, insights, steps);
  const playbook = buildPlaybook(events, steps, input.coverage, metrics);

  const presence: Record<string, number> = Object.fromEntries(playbook.map((r) => [r.channel, r.presence]));
  const firstReading = insights.observed_from?.date ?? null;
  const window = firstReading && insights.launch_date
    ? { first: firstReading, lag: days(insights.launch_date, firstReading) }
    : null;
  const coincided = coincidedLine(steps, presence);
  const answer = {
    shape: brief.headline,
    coincided: coincided.text,
    unseen: unseenLine(steps, playbook, window),
  };
  const basis = buildBasis(metrics);
  const attribution = attributionSummary(steps, readingSpacing(insights.reading_spacing_days));
  const credited = coincided.credited;

  const violations = [
    ...auditCrawl(events, metrics, { today: opts.as_of }),
    ...auditReport({
      stepCount: steps.length,
      launchDate: insights.launch_date,
      firstReading,
      text: [...Object.values(answer), basis, attribution, brief.headline, ...brief.paragraphs, brief.caveat],
      coincided: answer.coincided,
      unseen: answer.unseen,
      channelPresence: presence,
      creditedChannels: credited,
      siteTitles: events.filter((e) => e.source === "wayback" || e.source === "structure").map((e) => e.title),
    }),
  ];

  return {
    version: REPORT_VERSION,
    as_of: opts.as_of,
    app: input.app,
    answer,
    playbook,
    basis,
    moments: pickMoments(steps),
    steps,
    events,
    metrics,
    insights,
    brief,
    attribution,
    coverage: input.coverage,
    violations,
    withheld: [...new Set(violations.filter((v) => v.level === "error").map((v) => v.rule))],
  };
}
