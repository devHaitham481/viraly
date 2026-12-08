/**
 * TikTok — the founder's own account, from archived profile pages.
 *
 * TikTok has no public API for an account's history, and the commercial "social APIs" that offer one
 * resell scrapers of the logged-in app (see the 2026-12 Monid review in DECISIONS.md). This reads
 * the same thing archive.org already keeps for the App Store: public profile pages, captured over
 * time. No login, no signing, no circumvention.
 *
 * Two hard-won rules, from testing on Cal AI (2026-12-08):
 *
 * 1. **A handle is not an identity.** `@getcalai` was held by three different accounts across ten
 *    captures — ids 7356…, 7028…, 7641…, all named "Cal AI", created 2024, 2021 and 2026. Read
 *    naively, that is a follower count falling from 3,221 to 6. Every capture is therefore locked to
 *    one numeric account id, and captures from any other account are dropped and counted.
 * 2. **Most captures are walls.** Seven of Cal AI's ten were a login/verification page or an empty
 *    stub. Those are "couldn't read", never zero.
 *
 * The handle comes only from a link on the product's own site (`lib/handles.ts`). Without one the
 * source is `blocked` — never a guessed handle.
 */

import type { Event, Metric } from "../schema.ts";
import { httpStatus, type Ctx } from "../fetcher.ts";
import type { Source, SourceResult } from "./registry.ts";
import { parseEmbeddedJson, sampleEvenly } from "./appstore.ts";
import { clip } from "../text.ts";

const CDX = "http://web.archive.org/cdx/search/cdx";
/** Archived captures per crawl. Each is ~300KB and archive.org throttles hard. */
const MAX_CAPTURES = 12;
/** The videos worth a row on the timeline: the ones that took off, not all of them. */
const TOP_VIDEOS = 5;
const MIN_VIDEO_PLAYS = 10_000;

export const tiktokCdxUrl = (handle: string) =>
  `${CDX}?url=${encodeURIComponent(`tiktok.com/@${handle}`)}&output=json&filter=statuscode:200` +
  `&collapse=timestamp:6&fl=timestamp,original&limit=500`;

/** Raw bytes, for parsing. */
export const tiktokCaptureUrl = (ts: string, original: string) => `http://web.archive.org/web/${ts}id_/${original}`;

/** The replay a person can open. `id_` renders an unstyled, broken page. */
export const tiktokViewUrl = (ts: string, original: string) => `https://web.archive.org/web/${ts}/${original}`;

export interface TikTokVideo {
  id: string;
  /** Unix seconds. */
  createTime: number;
  plays: number;
  desc: string;
}

export interface TikTokProfile {
  accountId: string;
  nickname: string | null;
  /** Unix seconds, when TikTok exposes it. */
  createTime: number | null;
  followers: number | null;
  videos: number | null;
  likes: number | null;
  items: TikTokVideo[];
}

/** The page's embedded state, whichever format TikTok served that day. */
function embeddedState(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script[^>]*id="(__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE|__NEXT_DATA__)"[^>]*>([\s\S]*?)<\/script>/g;
  for (const m of html.matchAll(re)) {
    try {
      out.push(JSON.parse(m[2]));
    } catch {
      // A truncated capture: skip this blob, keep any others.
    }
  }
  // 2021–2022 pages assign it in script instead: `window['SIGI_STATE']={...};window[...]`. Cut the
  // object on its real brace boundaries — the next `;` may sit inside a caption.
  for (const m of html.matchAll(/window\[['"]SIGI_STATE['"]\]\s*=\s*\{/g)) {
    const parsed = parseEmbeddedJson(html, m.index! + m[0].length - 1, 0);
    if (parsed) out.push(parsed);
  }
  return out;
}

/** Every object in a parsed tree, with the key it sits under. Format-independent on purpose. */
function* objects(node: unknown, key = ""): Generator<[string, Record<string, unknown>]> {
  if (!node || typeof node !== "object") return;
  if (!Array.isArray(node)) yield [key, node as Record<string, unknown>];
  for (const [k, v] of Object.entries(node as Record<string, unknown>)) yield* objects(v, k);
}

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d+$/.test(v) ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const same = (a: unknown, handle: string) => typeof a === "string" && a.toLowerCase() === handle.toLowerCase();

/**
 * The profile of exactly `handle` from one archived page, or null when the page doesn't carry it —
 * a login wall, a verification page, an empty stub, or a page about someone else.
 *
 * Reads embedded JSON, never text patterns: the stats sit beside the user record in 2024+ pages
 * (`userInfo.{user, stats}`) and under the handle in 2022 ones (`UserModule.stats[handle]`), and a
 * pattern that grabbed the first `followerCount` on the page would happily take another account's.
 */
export function extractProfile(html: string, handle: string): TikTokProfile | null {
  let user: Record<string, unknown> | null = null;
  let stats: Record<string, unknown> | null = null;
  const items = new Map<string, TikTokVideo>();

  for (const state of embeddedState(html)) {
    for (const [, o] of objects(state)) {
      if (!user && same(o.uniqueId, handle) && typeof o.id === "string" && /^\d{6,}$/.test(o.id)) user = o;
      // 2024+: { user: {...}, stats: {...} } (statsV2 carries the same as strings)
      const u = o.user as Record<string, unknown> | undefined;
      if (!stats && u && same(u.uniqueId, handle)) stats = (o.stats ?? o.statsV2) as Record<string, unknown> | null;
      // 2022: UserModule.stats[handle]
      const byHandle = Object.entries(o).find(([k, v]) => same(k, handle) && v && typeof v === "object" && "followerCount" in (v as object));
      if (!stats && byHandle) stats = byHandle[1] as Record<string, unknown>;
      // A video: its own id, a creation time, a play count, and this account as the author.
      const s = o.stats as Record<string, unknown> | undefined;
      const author = o.author;
      const byThem = same(author, handle) || (author && typeof author === "object" && same((author as Record<string, unknown>).uniqueId, handle));
      const created = num(o.createTime);
      if (byThem && typeof o.id === "string" && created && s && num(s.playCount) !== null) {
        items.set(o.id, { id: o.id, createTime: created, plays: num(s.playCount)!, desc: typeof o.desc === "string" ? o.desc : "" });
      }
    }
  }

  if (!user) return null;
  return {
    accountId: user.id as string,
    nickname: typeof user.nickname === "string" ? user.nickname : null,
    createTime: num(user.createTime),
    followers: stats ? num(stats.followerCount) : null,
    videos: stats ? num(stats.videoCount) : null,
    likes: stats ? num(stats.heartCount ?? stats.heart) : null,
    items: [...items.values()],
  };
}

const isoDay = (unixSeconds: number) => new Date(unixSeconds * 1000).toISOString().slice(0, 10);
const tsDay = (ts: string) => `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
const compactPlays = (n: number) =>
  n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 1_000 ? `${+(n / 1_000).toFixed(1)}K` : String(n);

export const tiktok: Source = {
  id: "tiktok",
  tier: 0,
  hosts: ["web.archive.org"],
  needsHandle: "tiktok",

  async collect(app, ctx: Ctx): Promise<SourceResult> {
    const handle = app.handles.tiktok!;
    try {
      const rows = (JSON.parse(await ctx.fetchText(tiktokCdxUrl(handle))) as string[][]).slice(1);
      if (rows.length === 0) {
        return { events: [], metrics: [], coverage: { status: "empty", note: `no archived captures of tiktok.com/@${handle}` } };
      }

      const picked = sampleEvenly(rows, MAX_CAPTURES);
      const read: { ts: string; original: string; p: TikTokProfile }[] = [];
      let walls = 0;
      let unreachable = 0;
      for (const [ts, original] of picked) {
        try {
          const p = extractProfile(await ctx.fetchText(tiktokCaptureUrl(ts, original)), handle);
          if (p) read.push({ ts, original, p });
          else walls++;
        } catch {
          unreachable++;
        }
      }

      const sampled = `${rows.length} captures, sampled ${picked.length}`;
      if (read.length === 0) {
        return {
          events: [],
          metrics: [],
          coverage: {
            status: "failed",
            note: `${sampled}: none readable (${walls} login walls or empty pages, ${unreachable} unreachable)`,
          },
        };
      }

      // Lock to the account holding the handle most recently — the nearest to when the product's
      // site linked it. Everything from any other account is dropped, and said so.
      const lock = read.at(-1)!.p.accountId;
      const kept = read.filter((r) => r.p.accountId === lock);
      const others = new Set(read.filter((r) => r.p.accountId !== lock).map((r) => r.p.accountId));

      const metrics: Metric[] = [];
      for (const { ts, original, p } of kept) {
        const date = tsDay(ts);
        const url = tiktokViewUrl(ts, original);
        if (p.followers !== null) metrics.push({ date, metric: "tiktok_followers", value: p.followers, url });
        if (p.videos !== null) metrics.push({ date, metric: "tiktok_videos", value: p.videos, url });
        if (p.likes !== null) metrics.push({ date, metric: "tiktok_likes", value: p.likes, url });
      }

      const newest = kept.at(-1)!;
      const events: Event[] = [];
      const created = kept.map((r) => r.p.createTime).find((t) => t !== null);
      if (created) {
        events.push({
          date: isoDay(created),
          kind: "own_content",
          title: `Started a TikTok account, @${handle}`,
          source: "tiktok",
          by: newest.p.nickname,
          by_founder: true,
          url: tiktokViewUrl(newest.ts, newest.original),
          number: null,
          date_exact: true,
        });
      }

      // The videos that took off, each linked to the capture it was read from.
      const videos = new Map<string, { v: TikTokVideo; ts: string; original: string }>();
      for (const { ts, original, p } of kept) {
        for (const v of p.items) {
          const seen = videos.get(v.id);
          if (!seen || v.plays > seen.v.plays) videos.set(v.id, { v, ts, original });
        }
      }
      for (const { v, ts, original } of [...videos.values()]
        .filter(({ v }) => v.plays >= MIN_VIDEO_PLAYS)
        .sort((a, b) => b.v.plays - a.v.plays)
        .slice(0, TOP_VIDEOS)) {
        events.push({
          date: isoDay(v.createTime),
          kind: "own_content",
          title: `TikTok video, ${compactPlays(v.plays)} views${v.desc ? `: “${clip(v.desc.replace(/\s+/g, " "), 70)}”` : ""}`,
          source: "tiktok",
          by: newest.p.nickname,
          by_founder: true,
          url: tiktokViewUrl(ts, original),
          number: v.plays,
          date_exact: true,
        });
      }

      const gaps = [
        walls ? `${walls} login walls or empty pages` : "",
        unreachable ? `${unreachable} unreachable` : "",
        others.size
          ? `the handle belonged to ${others.size + 1} different accounts — kept account ${lock} (holding it most recently), dropped ${read.length - kept.length} captures from the others`
          : "",
      ].filter(Boolean);

      return {
        events,
        metrics,
        coverage: {
          status: gaps.length ? "partial" : "ok",
          note: `${sampled}: ${kept.length} readable for this account${gaps.length ? `; ${gaps.join("; ")}` : ""}`,
        },
      };
    } catch (err) {
      const status = httpStatus(err);
      return {
        events: [],
        metrics: [],
        coverage: {
          status: "failed",
          note: status ? `archive.org answered ${status} for the capture index` : err instanceof Error ? err.message : String(err),
        },
      };
    }
  },
};
