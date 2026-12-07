/**
 * Apple's iTunes Search API — the resolver, and the first source.
 *
 * Free, no auth, no key. One call returns 44 fields including the developer's name, the product's
 * domain (`sellerUrl`), the exact release date and the live rating count. It is the highest-value
 * endpoint in the whole catalogue (PRD §6.1) and the reason v1 is apps-only (DECISIONS.md D1).
 *
 * This module is the *shape* every later source copies: fetch → map to Event[]/Metric[] → return a
 * coverage row whether it worked or not. It is the one exception to the
 * `(app: AppIdentity) => ...` signature in PRD §12.2, because it runs *before* an identity exists —
 * it is what produces one.
 */

import type {
  AppIdentity,
  Candidate,
  Coverage,
  Event,
  Metric,
} from "../schema.ts";
import type { Ctx } from "../fetcher.ts";

const BASE = "https://itunes.apple.com";

export const searchUrl = (q: string) =>
  `${BASE}/search?term=${encodeURIComponent(q)}&entity=software&country=us&limit=12`;
export const lookupUrl = (id: string) =>
  `${BASE}/lookup?id=${encodeURIComponent(id)}&country=us`;

/** The subset of the 44 fields we actually read. Everything optional — Apple omits fields freely. */
interface ItunesResult {
  /** `software` for apps. This endpoint also returns songs, albums, podcasts and artists. */
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  sellerName?: string;
  artistName?: string;
  sellerUrl?: string;
  trackViewUrl?: string;
  artworkUrl100?: string;
  releaseDate?: string;
  currentVersionReleaseDate?: string;
  version?: string;
  userRatingCount?: number;
  averageUserRating?: number;
  bundleId?: string;
}

// Apple serves these endpoints as text/javascript, so parsing the body text is deliberate.
async function getJson(url: string, ctx: Ctx): Promise<{ results: ItunesResult[] }> {
  return JSON.parse(await ctx.fetchText(url));
}

/** Apple marks apps as `software`; everything else on this endpoint is a different product. */
export function isApp(r: { wrapperType?: string; kind?: string }): boolean {
  return /software/i.test(r.wrapperType ?? "") || /software/i.test(r.kind ?? "");
}

/** `2022-11-26T08:00:00Z` → `2022-11-26`. Returns null rather than inventing a date. */
function isoDate(raw: string | undefined): string | null {
  if (!raw) return null;
  const d = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

function hostOf(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Step 1 of resolution: a name query → candidates for the user to choose between.
 *
 * Deliberately does NOT auto-pick, even for a single result (DECISIONS.md D3). The App Store
 * currently holds two unrelated apps called "HabitKit"; picking the wrong one yields a complete,
 * confident, entirely wrong timeline.
 */
export async function searchApps(query: string, ctx: Ctx): Promise<Candidate[]> {
  const q = query.trim();
  if (!q) return [];

  const { results } = await getJson(searchUrl(q), ctx);

  return results
    .filter((r): r is ItunesResult & { trackId: number } => typeof r.trackId === "number")
    .map((r) => ({
      ios_id: String(r.trackId),
      name: r.trackName ?? "(untitled)",
      developer: r.sellerName ?? r.artistName ?? "(unknown developer)",
      domain: hostOf(r.sellerUrl),
      released: isoDate(r.releaseDate) ?? "",
      rating_count: r.userRatingCount ?? 0,
      rating_avg: typeof r.averageUserRating === "number" ? r.averageUserRating : null,
      artwork: r.artworkUrl100 ?? null,
      store_url: r.trackViewUrl ?? `https://apps.apple.com/app/id${r.trackId}`,
    }));
}

export interface ItunesCrawl {
  app: AppIdentity;
  events: Event[];
  metrics: Metric[];
  coverage: Coverage;
}

/**
 * Step 2: a chosen App Store id → identity, events and metrics.
 *
 * Never throws. A failure becomes `coverage.status = "failed"` with the reason, because a source
 * that can fail silently is the characteristic break of this system (PRD §9.9, EPICS Stage 6).
 */
export async function lookupApp(iosId: string, ctx: Ctx): Promise<ItunesCrawl> {
  const empty: AppIdentity = {
    name: "",
    domain: null,
    ios_id: iosId,
    play_id: null,
    founder: null,
    founder_source: null,
    developer: null,
    released: null,
    artwork: null,
    store_url: null,
    handles: {},
  };

  let r: ItunesResult;
  try {
    const { results } = await getJson(lookupUrl(iosId), ctx);
    if (!results?.length) {
      return {
        app: empty,
        events: [],
        metrics: [],
        coverage: { source: "itunes", status: "empty", note: `no app with id ${iosId}` },
      };
    }
    r = results[0];

    // The lookup endpoint resolves ANY iTunes id — songs, albums, podcasts, artists. Without this
    // check a music track id builds a perfectly-formed "app": a named target, a crawl, and six
    // sources all reporting they found nothing. Observed: id 1596550178 is a song, and became one.
    if (!isApp(r)) {
      return {
        app: empty,
        events: [],
        metrics: [],
        coverage: {
          source: "itunes",
          status: "empty",
          note: `id ${iosId} is a ${r.kind ?? r.wrapperType ?? "non-app"}, not an app`,
        },
      };
    }
  } catch (err) {
    return {
      app: empty,
      events: [],
      metrics: [],
      coverage: {
        source: "itunes",
        status: "failed",
        note: err instanceof Error ? err.message : String(err),
      },
    };
  }

  // Apple appends `?uo=4` (an affiliate/campaign param). Archived captures are keyed by the clean
  // URL, so keeping it would silently find zero Wayback snapshots.
  const storeUrl = (r.trackViewUrl ?? `https://apps.apple.com/app/id${iosId}`).split("?")[0];
  const developer = r.sellerName ?? r.artistName ?? null;
  const domain = hostOf(r.sellerUrl);
  const founder = developer && looksLikePerson(developer, r.trackName ?? "", domain) ? developer : null;

  const app: AppIdentity = {
    name: r.trackName ?? "",
    domain,
    ios_id: iosId,
    // The iOS bundle id is often the Play package id too — and often not (NGL's `fun.ask`, BeReal's
    // `AlexisBarreyat.BeReal`). Recorded as a guess; handle discovery replaces it with what the
    // site itself declares.
    play_id: r.bundleId ?? null,
    play_id_source: r.bundleId ? "ios bundle id (guess)" : null,
    developer,
    founder,
    founder_source: founder ? "itunes lookup sellerName" : null,
    released: isoDate(r.releaseDate),
    artwork: r.artworkUrl100 ?? null,
    store_url: storeUrl,
    // Populated by handle resolution, which needs the domain this lookup just produced.
    handles: {},
  };

  const events: Event[] = [];

  const released = isoDate(r.releaseDate);
  if (released) {
    events.push({
      date: released,
      kind: "launch",
      title: "iOS app released on the App Store",
      source: "itunes",
      by: developer,
      by_founder: true,
      url: storeUrl,
      number: null,
      date_exact: true,
    });
  }

  const versionDate = isoDate(r.currentVersionReleaseDate);
  if (versionDate && r.version) {
    events.push({
      date: versionDate,
      kind: "product_change",
      title: `Version ${r.version} released`,
      source: "itunes",
      by: developer,
      by_founder: true,
      url: storeUrl,
      number: null,
      date_exact: true,
    });
  }

  const metrics: Metric[] = [];
  if (typeof r.userRatingCount === "number") {
    metrics.push({
      // A live counter read today — not a historical point. The dated series comes from archived
      // store pages at E4.
      date: ctx.now().toISOString().slice(0, 10),
      metric: "ios_rating_count",
      value: r.userRatingCount,
      url: lookupUrl(iosId),
    });
  }

  return {
    app,
    events,
    metrics,
    coverage: {
      source: "itunes",
      status: "ok",
      note: `${events.length} events, ${metrics.length} metrics`,
    },
  };
}

/** Legal-entity words. A seller name carrying one is a company, never a person. */
const COMPANY = /\b(inc|llc|l\.l\.c|ltd|limited|gmbh|ug|ag|sas|sarl|s\.a|sa|bv|b\.v|ab|oy|pty|plc|corp|corporation|co|company|holdings|group|labs?|studios?|apps?|software|technologies|technology|tech|media|games|digital|ventures|solutions|interactive|mobile)\b\.?/i;

/**
 * Whether Apple's seller name is a person rather than a company.
 *
 * Two to four capitalised name tokens, no legal-entity word, and nothing shared with the app's name
 * or domain — "Sebastian Roehl" passes; "BeReal", "Hinge, Inc." and "NGL Labs" don't. Wrong in the
 * conservative direction on purpose: a missed founder costs a label, a company called a founder puts
 * a false name on every founder-side row.
 */
export function looksLikePerson(seller: string, appName: string, domain: string | null): boolean {
  const name = seller.trim();
  if (COMPANY.test(name)) return false;
  const tokens = name.split(/\s+/);
  if (tokens.length < 2 || tokens.length > 4) return false;
  if (!tokens.every((t) => /^\p{Lu}[\p{L}'’.-]*$/u.test(t))) return false;
  const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const brand = norm(domain?.split(".")[0] ?? "");
  const app = norm(appName.split(/[:\-–—|]/)[0]);
  return !tokens.some((t) => {
    const n = norm(t);
    return n.length >= 3 && ((brand && (brand.includes(n) || n.includes(brand))) || app.includes(n));
  });
}
