import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { gapLabel } from "../lib/impact.ts";

/**
 * The timeline draws elapsed time, not just dates. HabitKit's 468-day silence between registering
 * the domain and shipping the app is the single most important fact about how it grew, and equal
 * row spacing made it look identical to a three-day gap.
 */
describe("gapLabel", () => {
  test("ordinary spacing gets no marker", () => {
    // Captures land roughly every two months; marking every one of those is noise, not signal.
    assert.equal(gapLabel(0), null);
    assert.equal(gapLabel(45), null);
    assert.equal(gapLabel(74), null);
  });

  test("a real silence is labelled in months", () => {
    assert.equal(gapLabel(92), "3 months — nothing recorded");
    assert.equal(gapLabel(468), "15 months — nothing recorded");
  });

  test("long silences switch to years", () => {
    assert.equal(gapLabel(365 * 3), "3 years — nothing recorded");
  });

  test("it never claims nothing happened", () => {
    // A gap may be a quiet period or a hole in what the archive kept, and only the coverage report
    // can tell them apart. The timeline must not assert the first.
    const label = gapLabel(200)!;
    assert.match(label, /nothing recorded/);
    assert.equal(/nothing happened|inactive|quiet/i.test(label), false);
  });
});
