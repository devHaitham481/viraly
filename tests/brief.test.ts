import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { FIXTURE_DIR } from "../lib/fetcher.ts";
import { buildBrief } from "../lib/brief.ts";
import { computeInsights } from "../lib/insights.ts";
import { buildSteps } from "../lib/impact.ts";
import type { Event, Metric } from "../lib/schema.ts";

const ev = (date: string, over: Partial<Event> = {}): Event => ({
  date, kind: "product_change", title: "x", source: "appstore",
  by: null, by_founder: true, url: "https://example.com", number: null, date_exact: true, ...over,
});
const mt = (date: string, value: number): Metric => ({
  date, metric: "ios_rating_count", value, url: "https://example.com",
});

async function habitkitBrief() {
  const read = async (f: string) =>
    JSON.parse(await readFile(path.join(FIXTURE_DIR, "golden", f), "utf8"));
  const [wb, as, it] = await Promise.all([
    read("wayback-habitkit.json"), read("appstore-habitkit.json"), read("habitkit.json"),
  ]);
  const events = [...wb, ...as.events, ...it.events];
  const metrics = [...as.metrics, ...it.metrics];
  return buildBrief("HabitKit", events, metrics, computeInsights(events, metrics), buildSteps(events, metrics));
}

// Wording follows the plain-language pass (2026-12): "moves", "snapshots", "grew faster",
// "timing, not proof". The facts each test guards are unchanged.
describe("buildBrief on real data", () => {
  test("states the quiet build, the cadence and the acceleration", async () => {
    const b = await habitkitBrief();
    const all = b.paragraphs.join(" ");
    assert.match(all, /public for 15 months before the app came out/);
    assert.match(all, /16 feature updates/);
    // 7.7×, not the 11.2× this once pinned: growth is now total change over total time per window.
    // The old mean of per-interval rates let one short, noisy interval swing the multiple (audit
    // 2026-10-07), and the sentence now names the dated windows it compares.
    assert.match(all, /: 7\.\d× faster\./);
    assert.match(all, /\(Nov 2022–Feb 2024\)/);
  });

  test("the caveat carries the honesty rules through", async () => {
    // Most steps are unmeasurable; a summary that implied causation would undo lib/impact.ts.
    const b = await habitkitBrief();
    assert.match(b.caveat, /That's timing, not proof/);
    // 3: 1.3.0 and 1.4.0 share one measurement (the same readings either side), then the Apr 2023
    // store change and 1.10.0. This fixture set has no blog or podcast events.
    assert.match(b.caveat, /We could check only 3 of \d+ moves against growth/);
  });

  test("never claims a milestone it cannot date", async () => {
    // The 1,000 crossing sits inside a gap between readings, so it must be stated as a range.
    const b = await habitkitBrief();
    assert.match(b.paragraphs.join(" "), /passed 1,000 ratings somewhere between month \d+ and month \d+/);
  });
});

describe("honesty under sparse data", () => {
  test("says plainly when nothing is measurable", () => {
    const events = [ev("2023-01-01", { kind: "launch" }), ev("2023-06-01")];
    const b = buildBrief("X", events, [], computeInsights(events, []), buildSteps(events, []));
    assert.match(b.caveat, /We can't link any move to a change in growth/);
    // And it must not assert any effect.
    assert.equal(/picked up|grew faster|caused|drove|led to/i.test(b.paragraphs.join(" ")), false);
  });

  test("reports compounding rather than spikes when nothing coincides", () => {
    const events = [ev("2023-01-01", { kind: "launch" }), ev("2023-07-01")];
    const metrics = ["2023-05-01", "2023-06-01", "2023-08-01", "2023-09-01"].map((d, i) =>
      mt(d, 100 + i * 30),
    );
    const b = buildBrief("X", events, metrics, computeInsights(events, metrics), buildSteps(events, metrics));
    // It used to say "the shape is compounding, not spikes". No reading supports a claim about the
    // shape, and it was printed for apps whose growth had halved (audit 2026-10-07). It now says
    // only what was measured.
    assert.match(b.caveat, /none was followed by faster growth/);
    assert.equal(/compounding/i.test(b.caveat), false);
  });
});

describe("sections are omitted, not padded", () => {
  test("an empty crawl produces a caveat and nothing invented", () => {
    const b = buildBrief("X", [], [], computeInsights([], []), buildSteps([], []));
    assert.deepEqual(b.paragraphs, []);
    assert.ok(b.caveat.length > 0);
    assert.ok(b.headline.length > 0);
  });

  test("no pricing data means no pricing sentence", () => {
    const events = [ev("2023-01-01", { kind: "launch" })];
    const b = buildBrief("X", events, [], computeInsights(events, []), buildSteps(events, []));
    assert.equal(/plan|pricing|\$/i.test(b.paragraphs.join(" ")), false);
  });
});

describe("the brief states quality against scale", () => {
  test("it pairs the average with the count, never the average alone", async () => {
    // "4.9" on its own is a vanity number. The finding is that it held while the count rose 2,000×.
    const b = await habitkitBrief();
    assert.match(b.paragraphs.join(" "), /star rating stayed at 4\.9 while the number of ratings grew from 1 to 2,385/);
  });

  test("a real decline is not softened", () => {
    const metrics: Metric[] = [
      { date: "2023-01-01", metric: "ios_rating_avg", value: 4.8, url: "https://example.com" },
      { date: "2024-01-01", metric: "ios_rating_avg", value: 3.6, url: "https://example.com" },
    ];
    const b = buildBrief("X", [], metrics, computeInsights([], metrics), buildSteps([], metrics));
    assert.match(b.paragraphs.join(" "), /dropped from 4\.8 to 3\.6/);
  });

  test("the review rate is stated as a range, with the reason", () => {
    const metrics: Metric[] = [
      { date: "2026-02-15", metric: "play_installs", value: "500,000+", url: "https://example.com" },
      { date: "2026-02-15", metric: "play_rating_count", value: 10_100, url: "https://example.com" },
    ];
    const b = buildBrief("X", [], metrics, computeInsights([], metrics), buildSteps([], metrics));
    const all = b.paragraphs.join(" ");
    assert.match(all, /between 10 and 20 of every 1,000 people who installed it left a review/);
    assert.match(all, /Google Play only shows installs in brackets/);
  });
});

describe("the brief names what was dropped", () => {
  test("a removed page is stated, with what proves it", () => {
    const e = (over: Partial<Event>): Event => ev("2021-08-15", { source: "structure", date_exact: false, ...over });
    const events = [e({ title: "Published /sebsn — since removed (404 today)" })];
    const b = buildBrief("X", events, [], computeInsights(events, []), buildSteps(events, []));
    const all = b.paragraphs.join(" ");
    assert.match(all, /They took down 1 page: \/sebsn/);
    assert.match(all, /the live site says 404/);
  });

  test("nothing removed means no sentence about removals", () => {
    const events = [ev("2023-01-01", { kind: "launch" })];
    const b = buildBrief("X", events, [], computeInsights(events, []), buildSteps(events, []));
    assert.equal(/took down|404/.test(b.paragraphs.join(" ")), false);
  });
});
