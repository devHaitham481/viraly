/**
 * Which growth lever an event pulled, and whether it was a move at all.
 *
 * `kind` says what sort of thing happened; a reader asking "how did they get users?" wants it grouped
 * by *channel* — content, the store listing, pricing, press. Both are derived here, at read time, from
 * fields every event already has. Nothing is stored and the schema does not change (CLAUDE.md rule 5):
 * the mapping is a reading of the record, and a reading can be revised without recrawling anything.
 *
 * The rules match on titles our own sources write, so a source that changes its wording must change
 * this file too — `tests/channels.test.ts` pins every HabitKit event to catch exactly that.
 */

import type { Event, SourceId } from "./schema.ts";
import { isStockReleaseNote } from "./boilerplate.ts";

/**
 * The channel list, after the Distribution Map's 31 (2026): their names, because founders use them,
 * grouped into their five families plus the moves that sit next to growth. A channel we can't see
 * still gets a row — leaving it out would let an empty playbook read as "they didn't do this".
 */
export type Channel =
  // Content and search
  | "seo_content" // blog posts, guides, changelog, docs
  | "programmatic_seo" // one page per search, generated from data
  | "free_tools" // calculators and generators that rank and convert
  | "app_store_seo" // title, subtitle, description, screenshots, the store launch itself
  | "youtube" // how-to and screen-recording videos
  | "short_videos" // TikTok, Reels, Shorts — the founder's own accounts
  | "ai_answers" // being the answer ChatGPT and co. quote
  // Creators and audience
  | "founder_audience" // building in public, the founder's own following, open-source repos
  | "paid_creators" // UGC creators paid per view
  | "influencers" // deals with established creators
  | "partnerships" // revenue shares with someone who already reaches the buyers
  | "affiliates" // commission and referral programmes
  | "press" // podcasts, articles, press kits
  // Paid ads
  | "meta_ads"
  | "tiktok_ads"
  | "search_ads" // Google and Apple Search Ads
  | "other_ads" // a paid_ads event that doesn't say which platform
  // Communities and outreach
  | "launch_sites" // Product Hunt, Show HN
  | "reddit"
  | "communities" // Discord, Slack, Facebook groups, Indie Hackers
  | "email_list"
  | "outreach" // cold DMs, cold email, sales calls, comment-to-DM, in person
  // Built into the product
  | "word_of_mouth" // people sharing it unprompted
  | "marketplaces" // Chrome Web Store, Shopify, other platforms' app stores
  // Moves that sit next to growth (not channels, but what founders change alongside them)
  | "product"
  | "pricing"
  | "positioning";

export type Family = "content" | "creators" | "paid" | "outreach" | "product_led" | "moves";

export const FAMILIES: Record<Family, string> = {
  content: "Content and search",
  creators: "Creators and audience",
  paid: "Paid ads",
  outreach: "Communities and outreach",
  product_led: "Built into the product",
  moves: "Product moves",
};

/** Matches the `--color-fam-*` tokens in globals.css; SVG needs the value, not the class. */
export const FAMILY_COLORS: Record<Family, string> = {
  content: "#2f6fdb",
  creators: "#e0592a",
  paid: "#17936a",
  outreach: "#d99a14",
  product_led: "#d24d8b",
  moves: "#6b6857",
};

/**
 * `action` — something the product's side or the world did; it gets a step and an impact reading.
 * `outcome` — a threshold the growth series crossed. Measuring growth "around" growth is circular:
 *   "Play installs passed 100,000+" was one of only two HabitKit steps marked as a pickup, because
 *   the pickup *is* the event. Outcomes belong on the chart, not on the step list.
 * `context` — a dated fact that anchors the story but is not a growth lever (registering a domain).
 */
export type Role = "action" | "outcome" | "context";

export interface ChannelInfo {
  label: string;
  family: Family;
  /**
   * Sources that could have seen activity on this channel. A channel with no events reads as "they
   * didn't do this" unless the report can also say whether anything looked — an empty list means
   * nothing we run can see it, which is a different fact from looking and finding nothing.
   */
  sources: SourceId[];
  /** When nothing can see it, why — in the reader's words, not ours. */
  blind?: string;
  /** One move on this channel, for sentences: "a release", "a blog post". Defaults to "a <label> move". */
  one?: string;
}

/** Words that keep their capital mid-sentence: names, not nouns. */
const PROPER = /^(Meta|TikTok|YouTube|Reddit|Product Hunt|Google|ChatGPT|App Store|Apple)\b/;

/**
 * A label as it reads inside a sentence: "paid UGC creators", "Meta ads", "Product Hunt / Show HN".
 * Lower-casing the whole label produced "paid ugc creators" and "product hunt and show hn".
 */
export function inSentence(c: Channel): string {
  const label = CHANNELS[c].label;
  return PROPER.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}

/** One move on a channel, mid-sentence: "a release", "a Meta ads move". */
export const oneMove = (c: Channel) => CHANNELS[c].one ?? `a ${inSentence(c)} move`;

/** In report order for a channel with equal evidence. */
export const CHANNELS: Record<Channel, ChannelInfo> = {
  seo_content: { label: "Blog and SEO content", family: "content", sources: ["blog", "structure"], one: "a blog post" },
  programmatic_seo: { label: "Programmatic SEO", family: "content", sources: ["structure"] },
  free_tools: { label: "Free tools", family: "content", sources: [], blind: "not detected yet" },
  app_store_seo: { label: "App Store SEO", family: "content", sources: ["appstore", "itunes", "playstore"], one: "a store-listing change" },
  youtube: { label: "YouTube", family: "content", sources: [], blind: "needs a YouTube API key" },
  // TikTok via archived profile pages (lib/sources/tiktok.ts); Reels and Shorts are still unseen.
  short_videos: { label: "Short videos", family: "content", sources: ["tiktok"] },
  ai_answers: { label: "ChatGPT answers", family: "content", sources: [], blind: "no public record" },

  founder_audience: { label: "Founder's audience", family: "creators", sources: ["github"], blind: "X needs a logged-in browser" },
  paid_creators: { label: "Paid UGC creators", family: "creators", sources: [], blind: "creator deals are private" },
  influencers: { label: "Influencer deals", family: "creators", sources: [], blind: "creator deals are private" },
  partnerships: { label: "Partnerships", family: "creators", sources: [], blind: "partnership terms are private" },
  affiliates: { label: "Affiliates and referrals", family: "creators", sources: ["structure"] },
  press: { label: "Podcasts and press", family: "creators", sources: ["podcast"], one: "a podcast or article" },

  meta_ads: { label: "Meta ads", family: "paid", sources: [], blind: "ad library not connected yet" },
  tiktok_ads: { label: "TikTok ads", family: "paid", sources: [], blind: "ad library not connected yet" },
  search_ads: { label: "Google / Apple search ads", family: "paid", sources: [], blind: "no public record" },
  other_ads: { label: "Other paid ads", family: "paid", sources: [], blind: "ad library not connected yet" },

  launch_sites: { label: "Product Hunt / Show HN", family: "outreach", sources: ["producthunt", "hackernews"] },
  reddit: { label: "Reddit", family: "outreach", sources: ["reddit"] },
  communities: { label: "Communities", family: "outreach", sources: [], blind: "Discord and Slack are private" },
  email_list: { label: "Email list", family: "outreach", sources: [], blind: "inboxes are private" },
  outreach: { label: "Cold outreach", family: "outreach", sources: [], blind: "private by nature" },

  word_of_mouth: { label: "Word of mouth", family: "product_led", sources: ["hackernews", "reddit"] },
  marketplaces: { label: "Platform app stores", family: "product_led", sources: [], blind: "not detected yet" },

  product: { label: "Product releases", family: "moves", sources: ["appstore", "itunes", "structure"], one: "a release" },
  pricing: { label: "Pricing and paywall", family: "moves", sources: ["appstore", "structure"], one: "a pricing change" },
  positioning: { label: "Landing-page message", family: "moves", sources: ["wayback"], one: "a message change" },
};

/**
 * Every pricing title the sources write. Case-insensitive because `appstore.ts` emits the model name
 * as stored (`free —`, `paid_plus_iap —`); the case-sensitive version filed those under Product.
 * Exported so `brief.ts` classifies pricing the same way instead of keeping its own list.
 */
export const PRICING =
  /^(freemium|paid|free|paid_plus_iap|unknown) —|^(Monetization changed|Added plan|Removed plan|Retired plan|Price changed|Published a pricing page)\b/i;

export function roleOf(e: Event): Role {
  if (e.source === "playstore" && /^Play installs passed\b/.test(e.title)) return "outcome";
  if (e.source === "rdap") return "context";
  return "action";
}

/** Structure landmarks that are distribution, not product documentation. */
const PRESS_KIT = /^Published a press kit\b/;
const AFFILIATE = /^Launched an affiliate or creator programme\b/;
const PROGRAMMATIC = /^Programmatic SEO\b/;

export function channelOf(e: Event): Channel {
  switch (e.kind) {
    case "aso":
      return "app_store_seo";
    case "own_content":
      if (e.source === "tiktok") return "short_videos";
      if (e.source === "github") return "founder_audience";
      if (PRESS_KIT.test(e.title)) return "press";
      if (AFFILIATE.test(e.title)) return "affiliates";
      if (PROGRAMMATIC.test(e.title)) return "programmatic_seo";
      return "seo_content";
    case "community_post":
      return e.source === "reddit" ? "reddit" : "communities";
    case "earned_media":
      return "press";
    case "mention":
      return "word_of_mouth";
    case "paid_ads":
      // No source emits these yet. Each ad-library source must name its platform in the title;
      // anything that doesn't is "other", never guessed into Meta.
      if (/\b(meta|facebook|instagram)\b/i.test(e.title)) return "meta_ads";
      if (/\btiktok\b/i.test(e.title)) return "tiktok_ads";
      if (/\b(google|apple search|search ads)\b/i.test(e.title)) return "search_ads";
      return "other_ads";
    case "launch":
      return e.source === "producthunt" || e.source === "hackernews" ? "launch_sites" : "app_store_seo";
    case "product_change":
      if (e.source === "wayback") return "positioning";
      if (PRICING.test(e.title)) return "pricing";
      if (/^Languages changed\b/.test(e.title)) return "app_store_seo";
      return "product";
  }
}

/**
 * A release whose notes the archive didn't keep. Still a feature release — `appstore.ts` drops
 * maintenance versions before they become events — but there is nothing to say about it beyond the
 * number, so the timeline gives it one quiet line rather than a full row.
 */
export const isBareRelease = (e: Event) => /^Version \S+ released$/.test(e.title);

/** A release whose notes are a stock line — "bug fixes", "busy behind the scenes". */
export const isStockRelease = (e: Event) => {
  const notes = /^Version \S+: (.*)$/.exec(e.title)?.[1];
  return notes !== undefined && isStockReleaseNote(notes);
};

/** Nothing to say beyond a version number: render quietly, never count as "beyond bug fixes". */
export const isMaintenanceRelease = (e: Event) => isBareRelease(e) || isStockRelease(e);

/** Where a row came from, in the reader's words — "rdap" and "wayback" are our ids, not theirs. */
export const SOURCE_NAMES: Partial<Record<SourceId, string>> = {
  itunes: "App Store",
  appstore: "archived App Store page",
  playstore: "archived Google Play page",
  wayback: "Wayback Machine",
  structure: "archived site pages",
  rdap: "domain records",
  blog: "their blog",
  podcast: "podcast directory",
  hackernews: "Hacker News",
  github: "GitHub",
  producthunt: "Product Hunt",
  reddit: "Reddit",
  tiktok: "archived TikTok profile",
};

/**
 * What a timeline row is filed under. Background (a domain registration) and milestones (installs
 * passing 100,000) pulled no lever, so they never take a channel's name — a domain registration was
 * showing as "Product releases".
 */
export function rowLabel(e: Event): string {
  const role = roleOf(e);
  if (role === "context") return "Background";
  if (role === "outcome") return "Milestone";
  return CHANNELS[channelOf(e)].label;
}

