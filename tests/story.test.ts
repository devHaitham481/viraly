import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { DEMO } from "../lib/demo.ts";
import { packRows } from "../lib/curve.ts";
import { buildLanes, buildPath, buildPlays, storyText, timeDomain } from "../lib/story.ts";
import { CAUSAL, UBIQUITOUS } from "../lib/audit.ts";
import { CHANNELS, channelOf, isMaintenanceRelease, roleOf } from "../lib/channels.ts";
import type { Report } from "../lib/report.ts";

const report = DEMO as Report;
const lane = (family: string) => buildLanes(report).find((l) => l.family === family)!;

describe("packRows — labels on a time axis", () => {
  test("no two labels in a row overlap", () => {
    const items = [0, 20, 40, 60, 300, 310].map((x) => ({ x, width: 100 }));
    const out = packRows(items, 1000);
    for (const a of out) {
      for (const b of out) {
        if (a === b || a.row !== b.row) continue;
        assert.ok(a.left + 100 <= b.left || b.left + 100 <= a.left, `${a.x} and ${b.x} overlap in row ${a.row}`);
      }
    }
  });

  test("past maxRows a label becomes a dot (row -1), never an overlap", () => {
    const out = packRows([0, 1, 2, 3].map((x) => ({ x, width: 100 })), 1000, { maxRows: 2 });
    assert.deepEqual(out.map((o) => o.row).sort(), [-1, -1, 0, 1]);
  });

  test("higher priority wins a row", () => {
    const out = packRows([{ x: 0, width: 100, priority: 0 }, { x: 10, width: 100, priority: 5 }], 1000, { maxRows: 1 });
    assert.equal(out.find((o) => o.priority === 5)!.row, 0);
    assert.equal(out.find((o) => o.priority === 0)!.row, -1);
  });

  test("a label that would run off the right edge ends at its date instead", () => {
    const [o] = packRows([{ x: 950, width: 100 }], 1000);
    assert.equal(o.anchor, "end");
    assert.equal(o.left, 850);
  });
});

describe("lanes — every family drawn, including the ones we can't see", () => {
  test("one lane per family, in a fixed order", () => {
    assert.deepEqual(buildLanes(report).map((l) => l.family), ["content", "creators", "paid", "outreach", "product_led", "moves"]);
  });

  test("an empty paid-ads lane says we can't see ads, not that they ran none", () => {
    const paid = lane("paid");
    assert.equal(paid.chips.length, 0);
    assert.ok(paid.blind.includes("Meta ads"));
  });

  test("the blog post followed by faster growth is the filled chip", () => {
    const blog = lane("content").chips.find((c) => c.date === "2024-10-29");
    assert.ok(blog);
    assert.equal(blog.verdict, "accelerated");
  });

  test("a bare release with nothing measured gets no chip", () => {
    // 1.1, 1.5, 1.6 stacked the product lane ten rows deep and said nothing.
    for (const c of lane("moves").chips) {
      const step = report.steps.find((s) => s.date === c.date)!;
      const onLane = step.events.filter((e) => roleOf(e) === "action" && CHANNELS[channelOf(e)].family === "moves");
      assert.ok(c.verdict !== "unknown" || !onLane.every(isMaintenanceRelease), `chip for ${c.date} is only bare releases`);
    }
    assert.ok(!lane("moves").chips.some((c) => c.date === "2022-12-18"), "1.1 alone has no chip");
  });

  test("a background channel is never coloured as followed by growth", () => {
    for (const l of buildLanes(report)) {
      for (const c of l.chips) {
        const row = report.playbook.find((r) => r.channel === c.channel)!;
        if (row.presence >= UBIQUITOUS) assert.equal(c.verdict, "unknown");
      }
    }
  });

  test("every chip sits on the shared axis and links somewhere real", () => {
    for (const l of buildLanes(report)) {
      for (const c of l.chips) {
        assert.ok(c.at >= 0 && c.at <= 1);
        assert.match(c.url, /^https?:\/\//);
      }
    }
  });

  test("the axis spans the first move to the last snapshot", () => {
    const { t0, t1 } = timeDomain(report);
    assert.equal(new Date(t0).toISOString().slice(0, 10), "2021-07-31");
    assert.ok(t1 >= Date.parse("2026-09-01"));
  });
});

describe("the path — stranger to paying user", () => {
  const path = buildPath(report);

  test("five stages, in order", () => {
    assert.deepEqual(path.map((s) => s.stage), ["Get noticed", "Sign up", "First win", "Pay", "Share"]);
  });

  test("the first minutes inside the app are not seen, and say so", () => {
    const first = path.find((s) => s.stage === "First win")!;
    assert.equal(first.seen, false);
    assert.match(first.note!, /Not seen/);
  });

  test("pay shows the real prices", () => {
    assert.equal(path.find((s) => s.stage === "Pay")!.items[0].text, "$0.99/mo · $5.99/yr · $14.99 once");
  });
});

describe("plays — what a reader could copy", () => {
  const plays = buildPlays(report);

  test("only channels where they did something themselves", () => {
    for (const p of plays) assert.ok(report.playbook.find((r) => r.channel === p.channel)!.theirs > 0);
  });

  test("strongest evidence first: the blog play leads", () => {
    assert.equal(plays[0].channel, "seo_content");
    assert.equal(plays[0].timing.tone, "up");
  });

  test("their count is their own moves, not other people's", () => {
    const press = buildPlays(report, 99).find((p) => p.channel === "press")!;
    assert.match(press.did, /^1 move by them, 4 by others · 2023$/);
  });

  test("no causal claim anywhere in the story layer", () => {
    for (const t of storyText(report)) assert.doesNotMatch(t, CAUSAL, t);
  });
});
