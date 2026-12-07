/**
 * Phrases shared by the summary and the page.
 *
 * Kept apart from `brief.ts` because the page renders in the browser too, and `brief.ts` pulls in the
 * source modules, which read files. Nothing here imports more than the threshold it needs.
 */

import { FACTOR } from "./impact.ts";

const months = (days: number) => Math.round(days / 30.44);

/**
 * How a growth multiple reads, from the same threshold `lib/impact.ts` uses for a step. One rule for
 * "faster", "slower" and "about the same", so the summary can't call a halving "accelerating 0.5×".
 */
export function growthChange(multiple: number): string {
  if (multiple >= FACTOR) return `${multiple.toFixed(1)}× faster`;
  if (multiple <= 1 / FACTOR) {
    if (multiple >= 0.45) return "about half as fast";
    if (multiple < 0.45) return "less than half as fast";
  }
  return "about the same pace";
}

/** "roughly every 8 weeks" reads better than "a median of 57 days". */
export function cadence(medianDays: number): string {
  if (medianDays <= 10) return "roughly weekly";
  if (medianDays <= 24) return "roughly every two weeks";
  if (medianDays <= 45) return "roughly monthly";
  if (medianDays <= 75) return `roughly every ${Math.round(medianDays / 7)} weeks`;
  return `roughly every ${months(medianDays)} months`;
}

