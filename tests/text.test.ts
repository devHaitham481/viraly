import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { clip, unwrap } from "../lib/text.ts";

describe("clip", () => {
  test("leaves anything already short enough alone", () => {
    const short = "HabitKit · The Habit Tracker You Can Actually See";
    assert.equal(clip(short, 80), short);
  });

  test("cuts at a word boundary and marks the cut", () => {
    // The timeline wraps titles in quotation marks, so a mid-word cut — “…and streaks Build new h”
    // — reads as a rendering bug rather than as an excerpt.
    const long =
      "Consistency Tracker The coolest way to track your habits and streaks Build new habits by tracking them daily";
    const out = clip(long, 80);
    assert.ok(out.endsWith("…"), out);
    assert.match(out, /\w…$/, "should not cut mid-word");
    assert.ok(long.startsWith(out.slice(0, -1)), "must stay a prefix of the real copy");
  });

  test("never leaves dangling punctuation before the ellipsis", () => {
    const out = clip(`Track your habits with ease and view your data, ${"x".repeat(60)}`, 80);
    assert.equal(/[,;:.\-\s]…$/.test(out), false, out);
  });

  test("falls back to a hard cut when there is no boundary to use", () => {
    // One 200-character token: nothing to cut on, and returning it whole defeats the point.
    const out = clip("x".repeat(200), 80);
    assert.ok(out.length <= 81, `${out.length}`);
    assert.ok(out.endsWith("…"));
  });
});

describe("unwrap", () => {
  test("rejoins a sentence broken by a fixed-width wrap", () => {
    // The real HabitKit 1.9.0 note. Split on the newline, the title ended at "the".
    const wrapped =
      'This release fixes a bug which caused the Month view to ignore the\n"Week starts on Sunday" option.';
    assert.equal(
      unwrap(wrapped),
      'This release fixes a bug which caused the Month view to ignore the "Week starts on Sunday" option.',
    );
  });

  test("keeps real sentence breaks apart", () => {
    const text = "Added widgets.\nFixed a crash on launch.";
    assert.equal(unwrap(text), text);
  });

  test("keeps list items on their own lines", () => {
    // A bullet starts a new item, not a continuation, even when the line before it runs on.
    const text = "What's new in this release\n- Widgets\n- Dark mode";
    assert.equal(unwrap(text), text);
  });
});
