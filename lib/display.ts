/**
 * How an event reads to a person.
 *
 * Sources write titles for machines to match on — "Positioning changed to: “…”", "Version 1.2.0:
 * …", "Published /sebsn — since removed (404 today)" — and `lib/channels.ts` depends on that exact
 * wording. This layer rewrites them for the page only, so the sources and every rule that matches
 * on their titles stay untouched. The original is kept as the tooltip, so nothing is hidden.
 */

import type { Event } from "./schema.ts";
import { clip } from "./text.ts";

const RULES: [RegExp, (m: RegExpExecArray) => string][] = [
  [/^Positioning changed to: “?(.*?)”?$/, (m) => `New homepage headline: “${trimQuote(m[1])}”`],
  [/^First archived: “?(.*?)”?$/, (m) => `Website first archived: “${trimQuote(m[1])}”`],
  [/^Version (\S+?): (.*)$/, (m) => `Shipped ${shortVersion(m[1])}: ${m[2]}`],
  [/^Version (\S+) released$/, (m) => `Shipped ${shortVersion(m[1])}`],
  [/^Published (\S+) — since removed.*$/, (m) => `Put up ${m[1]}, later taken down`],
  [/^Domain (\S+) registered$/, (m) => `Registered ${m[1]}`],
  [/^iOS app released on the App Store$/, () => "Launched on the App Store"],
  [/^App Store subtitle changed to “(.*)”$/, (m) => `New App Store subtitle: “${m[1]}”`],
  [/^App Store title changed to “(.*)”$/, (m) => `New App Store name: “${m[1]}”`],
  [/^App Store description rewritten$/, () => "Rewrote the App Store description"],
  [/^Languages changed to: (.*)$/, (m) => `Store listing now in: ${m[1]}`],
  [/^Added plan: (.*)$/, (m) => `New plan: ${m[1]}`],
  [/^Retired plan: (.*)$/, (m) => `Dropped a plan: ${m[1]}`],
  [/^(freemium|free|paid|paid_plus_iap) — (.*)$/i, (m) => `Pricing: ${modelName(m[1])}, ${m[2]}`],
  [/^Play installs passed (.*)$/, (m) => `Passed ${m[1]} installs on Google Play`],
  [/^Published a press kit$/, () => "Put up a press kit"],
  [/^Published a public changelog$/, () => "Started a public changelog"],
  [/^Started publishing content \((.*)\)$/, (m) => `Started publishing articles (${m[1]})`],
  [/^Published (.+) on GitHub$/, (m) => `Open-sourced ${m[1]} on GitHub`],
];

function trimQuote(s: string): string {
  return clip(s.replace(/[“”]/g, "").replace(/\s+/g, " ").trim(), 64);
}

/** "1.10.0" → "1.10"; a trailing patch ".0" is noise to a reader. "1.0" stays "1.0". */
function shortVersion(v: string): string {
  return /^\d+\.\d+\.0$/.test(v) ? v.replace(/\.0$/, "") : v;
}

function modelName(model: string): string {
  return { freemium: "freemium", free: "free", paid: "paid up front", paid_plus_iap: "paid, with in-app purchases" }[
    model.toLowerCase()
  ] ?? model;
}

/** Blog titles arrive as "Post title · Site Blog"; the site is already on the page. */
function blogTitle(e: Event): string | null {
  if (e.source !== "blog") return null;
  return `Blog post: “${clip(e.title.replace(/\s+[·|–-]\s+[^·|–-]+$/, ""), 80)}”`;
}

export function displayTitle(e: Event): string {
  const blog = blogTitle(e);
  if (blog) return blog;
  if (e.source === "podcast") return `Podcast: ${clip(e.title, 90)}`;
  if (e.source === "hackernews" && e.kind === "mention") return `Hacker News post: “${clip(e.title, 80)}”`;
  for (const [re, fn] of RULES) {
    const m = re.exec(e.title);
    if (m) return fn(m);
  }
  return e.title;
}
