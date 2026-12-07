/**
 * Text that has to survive being read.
 *
 * Every source used to shorten titles its own way and at its own offset — Wayback at 80 with no
 * marker, the App Store at 96 with one, the blog at 90 with none — and all three cut mid-word. The
 * timeline wraps these in quotation marks, so the result reads as a rendering bug rather than as an
 * excerpt: `“…and streaks Build new h”`. One rule, applied everywhere, instead.
 */

/**
 * Trim to `max` characters on a word boundary, marking the cut with an ellipsis.
 *
 * The result is always a prefix of the original plus the marker, so a reader can tell an excerpt
 * from a whole line and nothing is ever invented. A single token longer than `max` has no boundary
 * to use and falls back to a hard cut — better a clipped word than an unbounded title.
 */
export function clip(raw: string, max: number): string {
  const text = raw.trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const kept = lastSpace > max * 0.5 ? cut.slice(0, lastSpace) : cut;
  return `${kept.replace(/[\s,;:.\-·–—]+$/, "")}…`;
}

/**
 * Join lines that a fixed-width wrap broke mid-sentence.
 *
 * Release notes arrive hard-wrapped. Splitting on every newline turned "…caused the Month view to
 * ignore the⏎"Week starts on Sunday" option." into a title ending at "the" — a sentence beheaded by
 * the column width of somebody's text box, which then looked like our own truncation bug.
 *
 * A newline is a wrap when the line before it does not finish a sentence and the line after it does
 * not start a new item. Bulleted lists therefore stay separate lines, which is what they are.
 */
export function unwrap(text: string): string {
  return text
    .split("\n")
    .reduce<string[]>((lines, line) => {
      const prev = lines.at(-1)?.trimEnd();
      const continues =
        prev !== undefined && prev !== "" && !/[.!?:;]$/.test(prev) && !/^\s*[-•*\d]/.test(line);
      if (continues) lines[lines.length - 1] = `${prev} ${line.trim()}`;
      else lines.push(line);
      return lines;
    }, [])
    .join("\n");
}

/**
 * Prose formatting, shared by every sentence the report writes.
 *
 * Kept in one place because each section rolled its own: one printed "6592" beside "1,038,589",
 * another "about 1 weeks", another rounded 30 months up to "3 years". Integers are always `en-US`
 * (this box is de-DE, and the server and hydrating browser can disagree otherwise).
 */
export const fmtInt = (n: number) => Math.round(n).toLocaleString("en-US");

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${fmtInt(n)} ${Math.round(n) === 1 ? one : many}`;
}

const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Oct 2024". */
export const monthYear = (iso: string) => `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

/** A span of days as a reader would say it: weeks under two months, months under two years, then years. */
export function duration(days: number): string {
  if (days < 14) return plural(days, "day");
  if (days < 61) return plural(Math.round(days / 7), "week");
  const months = Math.round(days / 30.44);
  if (months < 24) return plural(months, "month");
  const years = days / 365.25;
  // Half-years are worth saying ("4.5 years"); finer precision is false.
  const rounded = Math.round(years * 2) / 2;
  return `${rounded % 1 ? rounded.toFixed(1) : rounded} years`;
}

/** "Jul 31, 2021" — dates in prose read as dates, not as database keys. */
export const longDate = (iso: string) =>
  `${MONTH_NAMES[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}, ${iso.slice(0, 4)}`;

/** First letter up, for a phrase that opens a sentence. */
export const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
