import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { DEMO, DEMO_CRAWL } from "../lib/demo.ts";
import { FIXTURE_DIR } from "../lib/fetcher.ts";
import { buildBasis, buildPlaybook, buildReport, pickMoments, REPORT_VERSION } from "../lib/report.ts";
import { buildSteps } from "../lib/impact.ts";
import { UBIQUITOUS } from "../lib/audit.ts";
import type { Coverage, Event, Metric } from "../lib/schema.ts";

const ev = (date: string, over: Partial<Event> = {}): Event => ({
  date, kind: "product_change", title: "Version 2.0: x", source: "appstore", by: null,
  by_founder: true, url: "https://example.com", number: null, date_exact: true, ...over,
});
const mt = (date: string, value: number): Metric => ({
  date, metric: "ios_rating_count", value, url: "https://example.com",
});

const build = () => buildReport(DEMO_CRAWL, { as_of: DEMO_CRAWL.recorded_at });

describe("the HabitKit report", () => {
  test("matches the golden snapshot", async () => {
    // A diff here is a change to what a reader sees. Review it; regenerate only if it was the intent.
    const golden = JSON.parse(await readFile(path.join(FIXTURE_DIR, "golden", "report-habitkit.json"), "utf8"));
    assert.deepEqual(JSON.parse(JSON.stringify(build())), golden);
  });

  test("is a pure function of the crawl", () => {
    assert.deepEqual(build(), build());
    assert.equal(build().version, REPORT_VERSION);
  });

  test("the landing page renders the same report", () => {
    assert.deepEqual(DEMO.answer, build().answer);
    assert.deepEqual(DEMO.playbook, build().playbook);
  });

  test("answers the question in three lines", () => {
    const { answer } = build();
    assert.match(answer.shape, /Slow for a year/);
    // Two pickups, each credited to what was beside it. They were one step while 1.10.0 was misdated
    // 2024-11-01 — three days after the post. Apple's 2025 field reorder had given every release the
    // date of the one after it; dated correctly (Nov 26) the Nov 17 capture sits between them.
    // Product is credited, not background: by reading interval its moves are in 40%, under
    // UBIQUITOUS. The 65% that made it background was a share of steps, inflated by every
    // unmeasurable release counting as a step of its own.
    // Labels follow the Distribution Map's channel names (2026).
    assert.match(answer.coincided, /^Ratings grew faster right after 2 of the \d+ moves we could check: a blog post in Oct 2024 and a release in Nov 2024\./);
    assert.doesNotMatch(answer.coincided, /reading intervals/);
    // Channels nothing public can show are counted once, naming the ones founders credit most;
    // channels we could see but didn't this time are named in full.
    // Short videos left the "can't be seen" list when the TikTok source arrived (2026-12-08): they
    // are checkable now, so for an app whose site links no TikTok account they are "didn't check".
    assert.match(answer.unseen, /14 channels can't be seen from public data, including paid UGC creators and Meta ads\./);
    assert.match(answer.unseen, /We didn't check short videos, founder's audience and Reddit this time\./);
  });

  test("never states a cause", () => {
    // REPORT.md §5.2. The strongest the report may say is "grew faster right after" — timing, not proof.
    const r = build();
    const text = [...Object.values(r.answer), r.basis, r.attribution, r.brief.headline, ...r.brief.paragraphs, r.brief.caveat].join(" ");
    assert.equal(/\b(caused|drove|led to|worked|failed|because of)\b/i.test(text), false, text);
  });

  test("the chart basis says what was plotted, and that it is a proxy", () => {
    assert.equal(
      build().basis,
      "The line is App Store ratings: 21 snapshots, about 6 weeks apart, plus 11 Google Play install ranges. Ratings aren't users, but they rise with them.",
    );
  });
});

describe("playbook", () => {
  test("orders by strength of evidence, not volume", () => {
    const order = build().playbook.map((r) => r.channel);
    // Measured pickup → measured, no consistent pickup → used but unmeasured → not looked.
    // Blog and SEO content leads: its one measured step rose. (The press kit, which sat beside the
    // Feb 2023 slowdown, is press now — the channel names follow the Distribution Map.)
    assert.equal(order[0], "seo_content");
    const r = build().playbook;
    const firstBlind = r.findIndex((x) => x.group === "not_looked");
    assert.ok(r.slice(firstBlind).every((x) => x.group === "not_looked"), "not-checked channels come last");
  });

  test("a channel no source can see is 'not looked', never 'nothing found'", () => {
    const paid = build().playbook.find((r) => r.channel === "meta_ads")!;
    assert.equal(paid.looked, "no");
    assert.equal(paid.theirs + paid.world, 0);
  });

  test("names why a channel was only partly seen", () => {
    const r = build().playbook;
    const founder = r.find((x) => x.channel === "founder_audience")!;
    assert.equal(founder.looked, "no");
    assert.deepEqual(founder.unseen, [{ source: "github", why: "blocked: missing github handle" }]);
    const launches = r.find((x) => x.channel === "launch_sites")!;
    assert.deepEqual(launches.unseen, [{ source: "producthunt", why: "no collector yet" }]);
  });

  test("a step shared by two channels is flagged in both", () => {
    // The Feb 2023 step: the press kit beside 1.3.0 and 1.4.0, one measurement.
    const r = build().playbook;
    for (const c of ["product", "press"]) {
      const row = r.find((x) => x.channel === c)!;
      assert.equal(row.verdicts.slowed, 1, c);
      assert.ok(row.shared >= 1, c);
    }
  });

  test("a channel with a move between most readings is background, never a pickup", () => {
    // A weekly shipper with monthly readings: growth jumps in July, and a release sits beside it as
    // it sits beside everything. BeReal, in miniature.
    const metrics = Array.from({ length: 12 }, (_, m) =>
      mt(`2023-${String(m + 1).padStart(2, "0")}-01`, m < 6 ? 100 + m * 10 : 150 + (m - 5) * 100));
    const events = Array.from({ length: 52 }, (_, w) =>
      ev(new Date(Date.UTC(2023, 0, 2 + w * 7)).toISOString().slice(0, 10), { title: `Version 1.${w}: x` }));
    const r = buildReport({ app: DEMO_CRAWL.app, events, metrics, coverage: [] }, { as_of: "2024-01-01" });
    const product = r.playbook.find((x) => x.channel === "product")!;
    assert.ok(product.verdicts.accelerated >= 1);
    assert.ok(product.presence >= UBIQUITOUS, String(product.presence));
    assert.notEqual(product.group, "pickup");
    assert.match(r.answer.coincided, /A release lands between almost every pair of snapshots \(\d+%\), so one being nearby means little\./);
  });

  test("a source that failed does not count as looking", () => {
    const evs = [ev("2023-01-01", { kind: "own_content", source: "blog", title: "Post" })];
    const coverage: Coverage[] = [
      { source: "blog", status: "failed", note: "timeout" },
      { source: "structure", status: "ok" },
      { source: "github", status: "empty" },
    ];
    const row = buildPlaybook(evs, buildSteps(evs, []), coverage).find((x) => x.channel === "seo_content")!;
    assert.equal(row.looked, "partial");
    assert.deepEqual(row.unseen, [{ source: "blog", why: "failed: timeout" }]);
  });
});

describe("answer under sparse data", () => {
  test("says so when nothing is measurable", () => {
    const r = buildReport({ app: DEMO_CRAWL.app, events: [ev("2023-01-01")], metrics: [], coverage: [] }, { as_of: "2024-01-01" });
    assert.match(r.answer.coincided, /^We can't tie any move to a change in growth/);
    assert.equal(r.basis, "We found no growth snapshots, so we can't check any move against growth.");
  });

  test("calls flat growth compounding, not a failure", () => {
    const metrics = ["2023-05-01", "2023-06-01", "2023-08-01", "2023-09-01"].map((d, i) => mt(d, 100 + i * 30));
    const r = buildReport({ app: DEMO_CRAWL.app, events: [ev("2023-07-01")], metrics, coverage: [] }, { as_of: "2024-01-01" });
    // No longer followed by "growth looks compounding" — that was a claim about shape nothing measured.
    assert.equal(r.answer.coincided, "The one move we could check wasn't followed by faster growth.");
  });
});

describe("moments", () => {
  test("measured changes come first, and the list is capped", () => {
    const m = build().moments;
    assert.ok(m.length <= 6);
    assert.ok(m.some((s) => s.impact.verdict === "accelerated"));
    assert.ok(m.some((s) => s.events.some((e) => e.kind === "launch")));
    const dates = m.map((s) => s.date);
    assert.deepEqual(dates, [...dates].sort());
  });

  test("with nothing measured, launches and repositionings still surface", () => {
    const steps = buildSteps(
      [
        ev("2023-01-01", { kind: "launch", source: "itunes", title: "iOS app released on the App Store" }),
        ev("2023-06-01", { source: "wayback", title: "Positioning changed to: “x”" }),
        ev("2023-09-01"),
      ],
      [],
    );
    assert.deepEqual(pickMoments(steps).map((s) => s.date), ["2023-01-01", "2023-06-01"]);
  });
});

test("buildBasis handles a single reading without inventing a spacing", () => {
  assert.equal(buildBasis([mt("2023-01-01", 5)]), "The line is App Store ratings: 1 snapshot. Ratings aren't users, but they rise with them.");
});
