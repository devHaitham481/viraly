/**
 * Audit every stored crawl: build its report with the current code and list what it breaks.
 *
 * Unit tests prove the code right for the apps we wrote them about. This proves it for the apps we
 * didn't — every target in the database, rebuilt from stored rows, nothing refetched. Run it after
 * any change to a source or a derivation; a rule that fires anywhere is a class of bug, not an app's
 * quirk, and gets fixed in the code that produced it.
 *
 *   npm run audit            one line per app, then every violation
 *   npm run audit -- --json  machine-readable, for diffing two runs
 */

import { db } from "../lib/db/index.ts";
import { listTargets } from "../lib/compare.ts";
import { readCrawl } from "../lib/crawl.ts";

const json = process.argv.includes("--json");
const targets = await listTargets();
const rows: { name: string; ios_id: string; steps: number; withheld: string[]; violations: { rule: string; level: string; detail: string }[] }[] = [];

for (const t of targets) {
  const r = await readCrawl(t.crawl_id);
  if (!r) continue;
  rows.push({ name: t.name, ios_id: t.ios_id, steps: r.steps.length, withheld: r.withheld, violations: r.violations });
}
await db().end();

if (json) {
  console.log(JSON.stringify(rows, null, 2));
} else {
  const errors = (r: (typeof rows)[number]) => r.violations.filter((v) => v.level === "error").length;
  for (const r of rows) {
    const status = r.withheld.length ? `WITHHELD (${r.withheld.join(", ")})` : "ok";
    console.log(`${r.name.slice(0, 32).padEnd(32)} ${String(r.steps).padStart(4)} steps  ${String(errors(r)).padStart(3)} errors  ${status}`);
  }
  const byRule = new Map<string, number>();
  for (const r of rows) for (const v of r.violations) byRule.set(`${v.level} ${v.rule}`, (byRule.get(`${v.level} ${v.rule}`) ?? 0) + 1);
  console.log("\nBy rule:");
  for (const [k, n] of [...byRule].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(4)}  ${k}`);
  console.log("\nDetail:");
  for (const r of rows) {
    for (const v of r.violations) console.log(`  ${r.name.slice(0, 20).padEnd(20)} ${v.level.padEnd(5)} ${v.rule.padEnd(24)} ${v.detail.slice(0, 110)}`);
  }
}
