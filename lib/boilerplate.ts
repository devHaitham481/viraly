/**
 * Text that isn't the product talking.
 *
 * A site's menu, a cookie wall, a parked-domain listing, an app's stock "bug fixes" release note —
 * all of it parses cleanly and reads, once quoted in a timeline, as something the team said. Every
 * source that lifts copy off a page uses these, and `lib/audit.ts` uses the same ones to check the
 * output, so a page the extractors let through is a page the audit catches.
 */

/** A page that is a gate, an error, or someone else's placeholder rather than the product's copy. */
export const NOT_THE_SITE = new RegExp(
  [
    // gates
    String.raw`requires? javascript`, String.raw`enable (javascript|cookies)`, "cookies to be enabled",
    "you need to enable javascript", "checking your browser", "just a moment", "access denied",
    "attention required", "verify you are human",
    // parked and for-sale domains
    String.raw`domain (is )?for sale`, "buy this domain", "this domain may be for sale", "parked domain",
    "top searches", "related searches", String.raw`the leading .{1,40} site on the net`,
    // server defaults and errors
    String.raw`index of \/`, "welcome to nginx", "it works!", "default web site page", "404 not found",
    "page not found",
  ].join("|"),
  "i",
);

export const isNotTheSite = (text: string) => NOT_THE_SITE.test(text);

/**
 * Menu and footer text read as a headline: the same few words twice in a row ("Get Verified Contact
 * us Get Verified Contact us") — sites render their navigation twice, for desktop and mobile. Real
 * headlines don't stutter.
 */
export function looksLikeChrome(text: string): boolean {
  const words = text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter(Boolean);
  for (let n = 2; n <= 4; n++) {
    for (let i = 0; i + 2 * n <= words.length; i++) {
      if (words.slice(i, i + n).join(" ") === words.slice(i + n, i + 2 * n).join(" ")) return true;
    }
  }
  return false;
}

/**
 * Release notes that say nothing about what shipped.
 *
 * Weekly shippers reuse a stock line ("We've been busy behind the scenes…", "Bug fixes and
 * performance improvements") on every version. Counted as features, BeReal had "75 of 76 releases
 * announcing something beyond bug fixes", and the one growth pickup in its report was credited to
 * one of them.
 */
const STOCK_NOTES = new RegExp(
  [
    String.raw`^(minor )?bug fix(es)?`, String.raw`bug fixes and (performance |stability )?improvements`,
    "performance improvements", "stability improvements", "busy behind the scenes", "under the hood",
    "general improvements", "minor improvements", "small improvements", "various improvements",
    "we update the app regularly", "we regularly update", "thanks for using", "squashed some bugs",
    "smooth(er)? (and|&) (more )?(stable|reliable)", "as smooth and",
  ].join("|"),
  "i",
);

export const isStockReleaseNote = (notes: string) => STOCK_NOTES.test(notes);
