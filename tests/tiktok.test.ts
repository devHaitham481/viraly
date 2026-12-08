import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { extractProfile, tiktok, tiktokCaptureUrl } from "../lib/sources/tiktok.ts";
import { handleFromUrl, handlesFromHtml } from "../lib/handles.ts";
import { missingNeeds } from "../lib/sources/registry.ts";
import { channelOf } from "../lib/channels.ts";
import type { AppIdentity, Event } from "../lib/schema.ts";
import { FROZEN_NOW, offlineCtx } from "./helpers.ts";

const calai: AppIdentity = {
  name: "Cal AI", domain: "calai.app", ios_id: "6480417616", play_id: null, founder: null,
  founder_source: null, artwork: null, store_url: null, handles: { tiktok: "getcalai" },
};

describe("tiktok — reading an archived profile", () => {
  test("reads the 2022 page format, videos and all", async () => {
    // `window['SIGI_STATE']={...}` in a script, not a JSON tag. The only format that lists videos.
    const ctx = await offlineCtx();
    const p = extractProfile(await ctx.fetchText(tiktokCaptureUrl("20220119142307", "https://www.tiktok.com/@duolingo")), "duolingo");
    assert.ok(p);
    assert.equal(p.accountId, "6917704832925746181");
    assert.equal(p.followers, 2_300_000);
    assert.equal(p.videos, 101);
    assert.equal(p.items.length, 30);
    const top = [...p.items].sort((a, b) => b.plays - a.plays)[0];
    assert.equal(new Date(top.createTime * 1000).toISOString().slice(0, 10), "2021-12-13");
    assert.equal(top.plays, 10_200_000);
  });

  test("a page about someone else is not this account", async () => {
    const ctx = await offlineCtx();
    const html = await ctx.fetchText(tiktokCaptureUrl("20220119142307", "https://www.tiktok.com/@duolingo"));
    assert.equal(extractProfile(html, "getcalai"), null);
  });

  test("a login wall or an empty stub is unreadable, never zero", () => {
    assert.equal(extractProfile("<html><body>Log in to TikTok</body></html>", "getcalai"), null);
    assert.equal(extractProfile("", "getcalai"), null);
  });
});

describe("tiktok — one account, not one handle", () => {
  test("keeps only the account holding the handle most recently", async () => {
    // @getcalai belonged to three accounts across its captures (ids 7356…, 7028…, 7641…), with
    // 3,221, 206 and 6 followers. Read by handle, that is a decline that never happened.
    const { metrics, coverage } = await tiktok.collect(calai, await offlineCtx());
    assert.equal(coverage.status, "partial");
    assert.match(coverage.note!, /belonged to 3 different accounts — kept account 7641329458540839958/);
    assert.deepEqual(
      metrics.map((m) => [m.date, m.metric, m.value]),
      [
        ["2026-10-03", "tiktok_followers", 6],
        ["2026-10-03", "tiktok_videos", 37],
        ["2026-10-03", "tiktok_likes", 146],
      ],
    );
    for (const m of metrics) assert.doesNotMatch(m.url, /id_\//, "links are replays a person can open");
  });

  test("says how many captures were walls", async () => {
    const { coverage } = await tiktok.collect(calai, await offlineCtx());
    assert.match(coverage.note!, /7 login walls or empty pages/);
  });

  test("the account's start is a dated move on the short-videos channel", async () => {
    const { events } = await tiktok.collect(calai, await offlineCtx());
    const start = events.find((e) => e.title.startsWith("Started a TikTok account"));
    assert.ok(start);
    assert.equal(start.date, "2026-05-18");
    assert.equal(channelOf(start), "short_videos");
  });
});

describe("tiktok — coverage", () => {
  test("no captures at all is `empty`", async () => {
    const r = await tiktok.collect({ ...calai, handles: { tiktok: "zzqxwvnothinghere" } }, await offlineCtx());
    assert.equal(r.coverage.status, "empty");
    assert.deepEqual(r.events, []);
  });

  test("a broken archive is `failed` and never throws", async () => {
    const dead = { fetchText: async () => { throw new Error("boom"); }, now: () => new Date(FROZEN_NOW) };
    const r = await tiktok.collect(calai, dead);
    assert.equal(r.coverage.status, "failed");
  });

  test("no handle from their site means `blocked`, never a guessed handle", () => {
    assert.deepEqual(missingNeeds(tiktok, { ...calai, handles: {} }), ["tiktok handle"]);
  });

  test("declares its host so the limiter can throttle it", () => {
    assert.deepEqual(tiktok.hosts, ["web.archive.org"]);
  });
});

describe("tiktok — finding the handle", () => {
  test("only /@handle is an account", () => {
    assert.deepEqual(handleFromUrl("https://www.tiktok.com/@getcalai"), { key: "tiktok", value: "getcalai" });
    assert.equal(handleFromUrl("https://www.tiktok.com/discover/calorie-app"), null);
    assert.equal(handleFromUrl("https://www.tiktok.com/tag/calai"), null);
  });

  test("read from a link on the product's own site", async () => {
    const html = await (await offlineCtx()).fetchText("https://calai.app/");
    assert.equal(handlesFromHtml(html, "calai", null).handles.tiktok, "getcalai");
  });

  test("an own-content row from TikTok is a short video", () => {
    const e: Event = {
      date: "2024-01-01", kind: "own_content", title: "TikTok video, 1.2M views", source: "tiktok",
      by: null, by_founder: true, url: "https://web.archive.org/web/1/x", number: 1_200_000, date_exact: true,
    };
    assert.equal(channelOf(e), "short_videos");
  });
});
