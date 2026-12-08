/**
 * The report read as a story — lanes of moves under the growth curve, the path from stranger to
 * paying user, and the plays a reader could copy. All of it is a *reading* of a built `Report`:
 * pure, no fetching, nothing stored, so it can change without rebuilding a single report.
 *
 * The honesty rules carry over unchanged. A move is "followed by faster growth", never "worked"; a
 * channel nothing can see is drawn as a lane we can't see into, not left out; a play is something
 * this product did that the reader could try, never a promise of what it will do for them.
 */

import type { ChannelRow, Report } from "./report.ts";
import type { Event } from "./schema.ts";
import type { Step, Verdict } from "./impact.ts";
import { CHANNELS, FAMILIES, FAMILY_COLORS, channelOf, isMaintenanceRelease, roleOf, type Channel, type Family } from "./channels.ts";
import { displayTitle } from "./display.ts";
import { clip, plural } from "./text.ts";
import { UBIQUITOUS } from "./audit.ts";
import { packRows } from "./curve.ts";

// ── Shared words ────────────────────────────────────────────────────────────────────────────────

/** One sentence for what growth did after this channel's moves. Never stronger than the readings. */
export function growthLine(row: ChannelRow): { text: string; tone: "up" | "down" | "flat" | "none" } {
  const { accelerated: up, slowed: down, steady } = row.verdicts;
  const checked = up + down + steady;
  if (row.presence >= UBIQUITOUS) {
    return { text: "Happens between almost every pair of snapshots, so it can't be singled out", tone: "none" };
  }
  if (checked === 0) return { text: "Too few snapshots around these to tell", tone: "none" };
  const of = (n: number) => (checked === 1 ? "the one we could check" : `${n} of ${checked} we could check`);
  if (up > down) return { text: `Growth rose right after ${of(up)}`, tone: "up" };
  if (down > up) return { text: `Growth slowed right after ${of(down)}`, tone: "down" };
  if (up > 0) return { text: `Mixed: growth rose after ${up}, slowed after ${down}`, tone: "flat" };
  return { text: `No change in growth after ${of(steady)}`, tone: "flat" };
}

/**
 * A move in a few words, for a chip or a callout: the reader's title, cut at its second clause.
 * "Shipped 1.10: Dashboard Customization: We've added…" → "Shipped 1.10: Dashboard Customization".
 */
export function shortLabel(e: Event, max = 34): string {
  const t = displayTitle(e);
  const parts = t.split(/:\s/);
  const head = parts.length > 2 ? `${parts[0]}: ${parts[1]}` : t;
  return clip(head, max);
}

/** The move that best shows what a channel looked like for them: a recent one that says something. */
export function bestExample(events: Event[]): Event | undefined {
  const telling = events.filter((e) => !isMaintenanceRelease(e));
  return (telling.length ? telling : events).at(-1);
}

/** Their own-side and others' moves on one channel, oldest first. */
export function channelEvents(report: Pick<Report, "events">, channel: Channel): Event[] {
  return report.events
    .filter((e) => roleOf(e) === "action" && channelOf(e) === channel)
    .sort((a, b) => a.date.localeCompare(b.date));
}

// ── Lanes ───────────────────────────────────────────────────────────────────────────────────────

export const LANE_ORDER: Family[] = ["content", "creators", "paid", "outreach", "product_led", "moves"];

export interface Chip {
  date: string;
  channel: Channel;
  label: string;
  /** The full reader's title, for the tooltip. */
  title: string;
  url: string;
  /** Further moves on this lane folded into the chip — the readings can't tell them apart. */
  extra: number;
  /** `unknown` also when the channel is background noise (present beside almost every reading). */
  verdict: Verdict;
  byOthers: boolean;
  /** Position on the shared time axis, 0–1. */
  at: number;
  /** -1: no room for a label, drawn as a dot with the label as its tooltip. */
  row: number;
  anchor: "start" | "end";
}

export interface Lane {
  family: Family;
  label: string;
  color: string;
  chips: Chip[];
  rows: number;
  /** Channels in this family that nothing public can see. */
  blind: string[];
  /** Channels that something could see but didn't answer this time. */
  unchecked: string[];
  /** Channels we looked at and found nothing on. */
  empty: string[];
}

/** The window every lane and the curve share: first to last dated thing on the page. */
export function timeDomain(report: Pick<Report, "events" | "metrics">): { t0: number; t1: number } {
  const ts = [
    ...report.events.filter((e) => roleOf(e) !== "outcome").map((e) => Date.parse(e.date)),
    ...report.metrics.filter((m) => m.metric === "ios_rating_count").map((m) => Date.parse(m.date)),
  ].filter((t) => !Number.isNaN(t));
  if (ts.length === 0) return { t0: 0, t1: 1 };
  return { t0: Math.min(...ts), t1: Math.max(...ts) };
}

/** Rows of labels per lane before the rest become dots. More than this and a lane stops being scannable. */
const MAX_ROWS = 3;

/** Rough pixel width of a chip at 12px — enough to stack chips without overlap at the design width. */
const chipWidth = (label: string, extra: number) => label.length * 6.4 + 30 + (extra ? 24 : 0);

/**
 * One lane per channel family, one chip per step on it. A step is a set of moves the readings can't
 * tell apart, so a chip per step — not per event — is the finest grain the evidence supports.
 *
 * `width` is the design width of the lane area in px, used only to stack chips into rows.
 */
export function buildLanes(report: Pick<Report, "events" | "metrics" | "steps" | "playbook">, width = 860): Lane[] {
  const { t0, t1 } = timeDomain(report);
  const at = (d: string) => Math.min(1, Math.max(0, (Date.parse(d) - t0) / Math.max(1, t1 - t0)));
  const presence = new Map(report.playbook.map((r) => [r.channel, r.presence]));

  const raw = new Map<Family, Omit<Chip, "row" | "anchor">[]>();
  for (const step of report.steps) {
    const byFamily = new Map<Family, Event[]>();
    for (const e of step.events) {
      if (roleOf(e) !== "action") continue;
      const f = CHANNELS[channelOf(e)].family;
      byFamily.set(f, [...(byFamily.get(f) ?? []), e]);
    }
    for (const [family, events] of byFamily) {
      // A release with nothing to say beyond its number is a chip of noise — 1.1, 1.5, 1.6 stacked
      // the product lane ten rows deep. Kept only when the readings say something about its step.
      if (events.every(isMaintenanceRelease) && step.impact.verdict === "unknown") continue;
      const lead = bestExample(events)!;
      const channel = channelOf(lead);
      const background = (presence.get(channel) ?? 0) >= UBIQUITOUS;
      const chips = raw.get(family) ?? [];
      chips.push({
        date: step.date,
        channel,
        label: shortLabel(lead, 28),
        title: events.map(displayTitle).join(" · "),
        url: lead.url,
        extra: events.length - 1,
        verdict: background ? "unknown" : step.impact.verdict,
        byOthers: events.every((e) => !e.by_founder),
        at: at(step.date),
      });
      raw.set(family, chips);
    }
  }

  return LANE_ORDER.map((family) => {
    const packed = packRows(
      (raw.get(family) ?? []).map((c) => ({
        ...c,
        x: c.at * width,
        width: chipWidth(c.label, c.extra),
        // Measured moves get a label first; then their own moves over others'.
        priority: (c.verdict === "unknown" ? 0 : 2) + (c.byOthers ? 0 : 1),
      })),
      width,
      { maxRows: MAX_ROWS },
    );
    const rows = report.playbook.filter((r) => CHANNELS[r.channel].family === family);
    return {
      family,
      label: FAMILIES[family],
      color: FAMILY_COLORS[family],
      chips: packed.map(({ x: _x, width: _w, left: _l, priority: _p, ...c }) => c),
      rows: packed.length ? Math.max(0, ...packed.map((c) => c.row)) + 1 : 0,
      blind: rows.filter((r) => r.looked === "no" && CHANNELS[r.channel].sources.length === 0).map((r) => r.label),
      unchecked: rows.filter((r) => r.looked === "no" && CHANNELS[r.channel].sources.length > 0).map((r) => r.label),
      empty: rows.filter((r) => r.looked !== "no" && r.theirs + r.world === 0).map((r) => r.label),
    };
  });
}

// ── The path ────────────────────────────────────────────────────────────────────────────────────

export type Stage = "Get noticed" | "Sign up" | "First win" | "Pay" | "Share";
export const STAGES: Stage[] = ["Get noticed", "Sign up", "First win", "Pay", "Share"];

export interface PathStage {
  stage: Stage;
  /** Whether anything public shows this stage. "Not seen" is never "not there". */
  seen: boolean;
  items: { text: string; url?: string }[];
  note?: string;
}

const NOTICED: Family[] = ["content", "creators", "outreach", "paid"];
const SHARING: Channel[] = ["word_of_mouth", "affiliates", "marketplaces"];

const PERIOD: Record<string, string> = { week: "wk", month: "mo", year: "yr" };

/** Stranger → paying user, one stage at a time, saying plainly where public data goes dark. */
export function buildPath(report: Pick<Report, "app" | "playbook" | "insights" | "events">): PathStage[] {
  const used = (r: ChannelRow) => r.theirs + r.world > 0;
  const linkOf = (c: Channel) => bestExample(channelEvents(report, c))?.url;

  const noticed = report.playbook.filter((r) => used(r) && NOTICED.includes(CHANNELS[r.channel].family));

  const stores: PathStage["items"] = [];
  if (report.app.store_url) stores.push({ text: "Download from the App Store", url: report.app.store_url });
  if (report.app.play_id) {
    stores.push({ text: "Download from Google Play", url: `https://play.google.com/store/apps/details?id=${report.app.play_id}` });
  }

  const prices = report.insights.current_pricing.map(
    (p) => `$${p.price}${p.period === "lifetime" ? " once" : `/${PERIOD[p.period] ?? p.period}`}`,
  );
  const pricingRow = report.playbook.find((r) => r.channel === "pricing");
  const pricingMoves = pricingRow ? pricingRow.theirs : 0;

  const sharing = report.playbook.filter((r) => SHARING.includes(r.channel));
  const shared = sharing.filter(used);

  return [
    {
      stage: "Get noticed",
      seen: noticed.length > 0,
      items: noticed.map((r) => ({ text: `${r.label} · ${r.theirs + r.world}`, url: linkOf(r.channel) })),
      note: noticed.length ? undefined : "Nothing public shows how people first heard of it.",
    },
    {
      stage: "Sign up",
      seen: stores.length > 0,
      items: stores,
      note: stores.length ? undefined : "No store listing found.",
    },
    {
      stage: "First win",
      seen: false,
      items: [],
      note: "Not seen — we don't install apps, so the first minutes inside it aren't visible.",
    },
    {
      stage: "Pay",
      seen: prices.length > 0,
      items: prices.length ? [{ text: prices.join(" · "), url: report.app.store_url ?? undefined }] : [],
      note: prices.length
        ? pricingMoves > 1
          ? `Pricing changed ${pricingMoves} times on record.`
          : undefined
        : "No prices on the store page.",
    },
    {
      stage: "Share",
      seen: shared.length > 0,
      items: shared.map((r) => ({ text: `${r.label} · ${r.theirs + r.world}`, url: linkOf(r.channel) })),
      note: shared.length
        ? undefined
        : sharing.some((r) => r.looked !== "no")
          ? "We looked for referral, affiliate and sharing features and found none."
          : "Not seen.",
    },
  ];
}

// ── Plays ───────────────────────────────────────────────────────────────────────────────────────

interface PlayTemplate {
  title: string;
  stage: Stage;
  /** Typical effort for a small team — general advice, not a fact about this product. */
  effort: string;
  /** The first number to watch if you try it. */
  metric: string;
  how: string;
}

/**
 * What each channel looks like as something a reader could try. General advice, written once per
 * channel; the evidence that this product did it comes from the report, never from here.
 */
const TEMPLATES: Partial<Record<Channel, PlayTemplate>> = {
  seo_content: {
    title: "Write the posts your users search for",
    stage: "Get noticed",
    effort: "A few hours a post",
    metric: "Search visits to each post",
    how: "Pick the questions people type before they'd need your app, answer each in a post that shows the app doing it, and link to the store.",
  },
  programmatic_seo: {
    title: "One page per search, generated from data",
    stage: "Get noticed",
    effort: "A week to set up",
    metric: "Pages indexed, then visits per page",
    how: "Find a search pattern with many variants, build one template, and fill it from data you already have.",
  },
  app_store_seo: {
    title: "Rewrite your store listing like an ad",
    stage: "Get noticed",
    effort: "An afternoon per change",
    metric: "Store page views and conversion",
    how: "Change one thing at a time — subtitle, first screenshot, description — and keep each change long enough to read the result.",
  },
  short_videos: {
    title: "Post short videos of the app in use",
    stage: "Get noticed",
    effort: "An hour a video",
    metric: "Views per video, then profile clicks",
    how: "Screen-record one outcome per video, put the hook in the first second, and post on a fixed rhythm.",
  },
  youtube: {
    title: "Make the how-to videos people search for",
    stage: "Get noticed",
    effort: "A day a video",
    metric: "Search views per video",
    how: "Answer one searched question per video with the app on screen, and link the store in the description.",
  },
  founder_audience: {
    title: "Build in public under your own name",
    stage: "Get noticed",
    effort: "An hour a week",
    metric: "Followers and replies, then sign-ups from links",
    how: "Share what you shipped, what you learned and real numbers, on a fixed rhythm, from your own account.",
  },
  press: {
    title: "Tell your story on podcasts",
    stage: "Get noticed",
    effort: "A few hours a pitch",
    metric: "Downloads or store visits in the week after",
    how: "List the shows your users and peers listen to and pitch the founder story with one number in it.",
  },
  affiliates: {
    title: "Pay the people who send you users",
    stage: "Share",
    effort: "A week to set up",
    metric: "Sign-ups per affiliate link",
    how: "Offer a share of the first payment, give each partner a tracked link, and list the program on your site.",
  },
  launch_sites: {
    title: "Launch where builders look",
    stage: "Get noticed",
    effort: "A day to prepare",
    metric: "Visits on launch day and the week after",
    how: "Post on Product Hunt or Show HN with a plain title, the founder in the comments, and a reason to try it today.",
  },
  reddit: {
    title: "Be useful in the subreddits your users read",
    stage: "Get noticed",
    effort: "Half an hour a day",
    metric: "Clicks from your profile and posts",
    how: "Answer questions where the app is a real answer, say you built it, and follow each subreddit's rules.",
  },
  communities: {
    title: "Show up in the communities your users are in",
    stage: "Get noticed",
    effort: "Half an hour a day",
    metric: "Sign-ups from each community link",
    how: "Join two or three, help first, and share the app where it answers a question.",
  },
  word_of_mouth: {
    title: "Make the app easy to talk about",
    stage: "Share",
    effort: "A week",
    metric: "Share actions per active user",
    how: "Give people something worth showing — a streak, a result, a card — and a one-tap way to share it.",
  },
  product: {
    title: "Ship visible updates, and say so",
    stage: "First win",
    effort: "Every release",
    metric: "Ratings and reviews in the weeks after a release",
    how: "Write release notes a user would read, lead with one feature, and post the update where your users are.",
  },
  pricing: {
    title: "Test your pricing in the open",
    stage: "Pay",
    effort: "An afternoon per change",
    metric: "Paying users per 100 installs",
    how: "Offer a monthly, a yearly and a one-time plan, change one price at a time, and keep each long enough to compare.",
  },
  positioning: {
    title: "Rewrite the one-line pitch until it sticks",
    stage: "Get noticed",
    effort: "An hour per version",
    metric: "Homepage visits to store clicks",
    how: "Say who it's for and the result they get in one line, put it on the homepage and the store, and compare versions.",
  },
};

export interface Play extends PlayTemplate {
  channel: Channel;
  /** What this product did on the channel, counted. */
  did: string;
  /** What growth did after it — timing, never cause. */
  timing: ReturnType<typeof growthLine>;
  example?: Event;
}

const yearSpan = (a: string | null, b: string | null) =>
  !a ? "" : a.slice(0, 4) === b?.slice(0, 4) ? a.slice(0, 4) : `${a.slice(0, 4)}–${b?.slice(0, 4)}`;

/**
 * Up to `max` plays, in the playbook's order — strongest evidence first. Only channels where *they*
 * did something: a play backed by other people's posts about them is not a play they ran.
 */
export function buildPlays(report: Pick<Report, "playbook" | "events">, max = 6): Play[] {
  const plays: Play[] = [];
  for (const row of report.playbook) {
    const t = TEMPLATES[row.channel];
    if (!t || row.theirs === 0) continue;
    const events = channelEvents(report, row.channel).filter((e) => e.by_founder);
    // Their own moves' span: the row's first/last include other people's, so a press kit in 2023
    // plus four podcasts others ran read as "1 move, 2023–2026".
    const span = events.length ? yearSpan(events[0].date, events.at(-1)!.date) : "";
    plays.push({
      ...t,
      channel: row.channel,
      did: `${plural(row.theirs, "move")} by them${row.world ? `, ${row.world} by others` : ""}${span ? ` · ${span}` : ""}`,
      timing: growthLine(row),
      example: bestExample(events),
    });
    if (plays.length === max) break;
  }
  return plays;
}

/** Every sentence the story layer prints, for the audit's wording checks. */
export function storyText(report: Report): string[] {
  return [
    ...buildPlays(report, 99).flatMap((p) => [p.title, p.how, p.did, p.timing.text]),
    ...buildPath(report).flatMap((s) => [s.note ?? "", ...s.items.map((i) => i.text)]),
  ].filter(Boolean);
}

export type { Step };
