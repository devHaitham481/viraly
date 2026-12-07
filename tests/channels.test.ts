import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DEMO } from "../lib/demo.ts";
import { CHANNELS, FAMILIES, channelOf, inSentence, isBareRelease, roleOf, type Channel } from "../lib/channels.ts";
import { buildSteps } from "../lib/impact.ts";
import type { Event } from "../lib/schema.ts";

const ev = (over: Partial<Event>): Event => ({
  date: "2024-01-01", kind: "product_change", title: "x", source: "appstore", by: null,
  by_founder: true, url: "https://example.com", number: null, date_exact: true, ...over,
});

/**
 * The channel rules match on titles our own sources write. Pinning the whole HabitKit crawl means a
 * source that rewords a title fails here, instead of silently moving its events to another channel.
 */
describe("channels on the recorded HabitKit crawl", () => {
  test("every event lands on the channel a reader would expect", () => {
    const counts: Partial<Record<Channel, number>> = {};
    for (const e of DEMO.events) {
      if (roleOf(e) !== "action") continue;
      const c = channelOf(e);
      counts[c] = (counts[c] ?? 0) + 1;
    }
    // Channel names follow the Distribution Map's (2026), so the press kit now counts as press
    // rather than "own content", and listing rewrites as App Store SEO.
    assert.deepEqual(counts, {
      positioning: 5, // first archived + 4 repositionings
      product: 17, // 16 feature releases + a page later taken down
      app_store_seo: 5, // the store launch + 4 listing rewrites
      seo_content: 6, // 4 posts, changelog, "started publishing"
      press: 5, // 4 podcasts + the press kit
      pricing: 4, // freemium + 3 added plans
      word_of_mouth: 1, // the HN thread
    });
  });

  test("install thresholds are outcomes, domain registration is context", () => {
    const outcomes = DEMO.events.filter((e) => roleOf(e) === "outcome").map((e) => e.title);
    assert.deepEqual(outcomes, ["Play installs passed 100,000+", "Play installs passed 500,000+"]);
    const context = DEMO.events.filter((e) => roleOf(e) === "context").map((e) => e.source);
    assert.deepEqual(context, ["rdap"]);
  });

  test("outcomes never become steps", () => {
    for (const s of DEMO.steps) {
      for (const e of s.events) assert.notEqual(roleOf(e), "outcome", `${s.date}: ${e.title}`);
    }
  });

  test("leaves two measurable pickups, neither of them an outcome", () => {
    // With the install threshold counted as a step, HabitKit showed a pickup that was growth
    // "coinciding" with itself. What remains is the Oct 29 post and 1.10.0 (Nov 26) — separate
    // pickups since 1.10.0 is dated correctly and the Nov 17 capture sits between them.
    const up = DEMO.steps.filter((s) => s.impact.verdict === "accelerated");
    assert.deepEqual(up.map((s) => [s.date, [...new Set(s.events.map(channelOf))]]), [
      ["2024-10-29", ["seo_content"]],
      ["2024-11-26", ["product"]],
    ]);
  });
});

describe("channel rules", () => {
  test("launch platforms are separated from the store launch", () => {
    assert.equal(channelOf(ev({ kind: "launch", source: "itunes" })), "app_store_seo");
    assert.equal(channelOf(ev({ kind: "launch", source: "producthunt" })), "launch_sites");
    assert.equal(channelOf(ev({ kind: "launch", source: "hackernews" })), "launch_sites");
  });

  test("pricing and localisation are pulled out of product changes", () => {
    assert.equal(channelOf(ev({ title: "Price changed from $1 to $2" })), "pricing");
    assert.equal(channelOf(ev({ title: "Monetization changed: paid → freemium" })), "pricing");
    assert.equal(channelOf(ev({ title: "Published a pricing page", source: "structure" })), "pricing");
    assert.equal(channelOf(ev({ title: "Languages changed to: EN, DE" })), "app_store_seo");
    assert.equal(channelOf(ev({ title: "Version 2.0: widgets" })), "product");
  });

  test("an outcome is excluded even when it is the only event", () => {
    const steps = buildSteps(
      [ev({ source: "playstore", title: "Play installs passed 10,000+", by_founder: false })],
      [],
    );
    assert.deepEqual(steps, []);
  });

  test("a release is bare only when it has no notes", () => {
    assert.equal(isBareRelease(ev({ title: "Version 1.4.0 released" })), true);
    assert.equal(isBareRelease(ev({ title: "Version 1.2.0: Home Screen Widgets." })), false);
  });

  test("paid ads say that nothing can see them yet", () => {
    // An empty source list is the report's cue to print "not looked", never "they ran no ads".
    for (const c of ["meta_ads", "tiktok_ads", "search_ads", "other_ads"] as const) {
      assert.deepEqual(CHANNELS[c].sources, [], c);
      assert.ok(CHANNELS[c].blind, `${c} says why`);
    }
  });

  test("an ad that doesn't name its platform is never guessed into Meta", () => {
    assert.equal(channelOf(ev({ kind: "paid_ads", title: "Ran 12 ads" })), "other_ads");
    assert.equal(channelOf(ev({ kind: "paid_ads", title: "Ran 12 Instagram ads" })), "meta_ads");
    assert.equal(channelOf(ev({ kind: "paid_ads", title: "Started TikTok ads" })), "tiktok_ads");
  });

  test("distribution landmarks leave 'content' for the channel they really are", () => {
    assert.equal(channelOf(ev({ kind: "own_content", source: "structure", title: "Published a press kit" })), "press");
    assert.equal(channelOf(ev({ kind: "own_content", source: "structure", title: "Launched an affiliate or creator programme" })), "affiliates");
    assert.equal(channelOf(ev({ kind: "own_content", source: "structure", title: "Programmatic SEO: 40 pages under /compare" })), "programmatic_seo");
    assert.equal(channelOf(ev({ kind: "own_content", source: "github", title: "Published x on GitHub" })), "founder_audience");
    assert.equal(channelOf(ev({ kind: "community_post", source: "reddit" })), "reddit");
    assert.equal(channelOf(ev({ kind: "community_post", source: "podcast" })), "communities");
  });

  test("labels read naturally mid-sentence", () => {
    assert.equal(inSentence("paid_creators"), "paid UGC creators");
    assert.equal(inSentence("meta_ads"), "Meta ads");
    assert.equal(inSentence("launch_sites"), "Product Hunt / Show HN");
    assert.equal(inSentence("product"), "product releases");
  });

  test("every channel belongs to one of the families", () => {
    for (const [c, info] of Object.entries(CHANNELS)) assert.ok(FAMILIES[info.family], c);
  });
});
