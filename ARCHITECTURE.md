# Architecture

**Status:** proposed · **Date:** 2026-10-06 · Companion to `REPORT.md` (what we produce) and `PRD.md`
(why).

How Viraly turns an app name into a published, citable report — and the changes needed to get from
today's crawler to a public library. Most of the system already exists; this document names the
layers, keeps what works, and specifies the five additions.

---

## 1. Principles

These are the rules the existing code already follows. The design extends them; it does not trade
any of them away.

1. **Deterministic by default.** Every fact and every judgement is computed. A model, where one
   exists, writes prose from computed sentences and is forbidden new numbers. This keeps the golden
   suite meaningful, the cost near zero, and — under PRD §11.2 / issue §7.4 — the legal position
   defensible: every claim is re-derivable.
2. **The record and the reading are separate layers.** Collectors produce facts (`events`,
   `metrics`, `coverage`). Derivations interpret them. A collector never decides what something
   meant; a derivation never fetches.
3. **Absence is a status, not a gap.** Coverage is written on success and failure, per source, and
   carried all the way into the report (`REPORT.md` §4.3 "Looked?").
4. **History is immutable; store it once.** Dated captures are fetched once, forever. This is what
   makes a library economically possible.
5. **The store id is the key.** Identity is resolved before anything is collected, and every source
   scopes to it.

---

## 2. Layers

```
                ┌──────────────────────────────────────────────────────────────┐
  name ───────▶ │ L0  Resolve        itunes lookup → candidates → user picks   │  sync, in request
                │                    → AppIdentity + handles + external ids    │
                └──────────────┬───────────────────────────────────────────────┘
                               │ createCrawl(): 1 crawl row + N source_runs
                ┌──────────────▼───────────────────────────────────────────────┐
                │ L1  Collect        worker claims source_runs (SKIP LOCKED)   │  async, N workers
                │                    Source.collect(app, ctx)                  │
                │                    ctx = cache → limiter → fetch             │
                └──────────────┬───────────────────────────────────────────────┘
                               │ writes                     ┌───────────────────┐
                               ├──────────────────────────▶ │ artifacts (NEW)   │ content-addressed,
                               │                            │ http_cache        │ immutable bodies
                ┌──────────────▼───────────────────────────┐└───────────────────┘
                │ L2  Record         events · metrics · coverage (source_runs) │  the facts
                │                    + auditCrawl() invariants                 │
                └──────────────┬───────────────────────────────────────────────┘
                               │ pure functions, no I/O
                ┌──────────────▼───────────────────────────────────────────────┐
                │ L3  Derive         channelOf · roleOf · buildSteps/impact    │  the reading
                │                    computeInsights · playbook · brief        │
                │                    (optional) narrate — prose only           │
                └──────────────┬───────────────────────────────────────────────┘
                               │ buildReport(crawl) → Report
                ┌──────────────▼───────────────────────────────────────────────┐
                │ L4  Publish        reports (NEW): versioned snapshots,       │  the library
                │                    review_status, corrections = diffs        │
                └──────────────┬───────────────────────────────────────────────┘
                ┌──────────────▼───────────────────────────────────────────────┐
                │ L5  Surfaces       /r/[app] report · library · /compare ·    │  Next.js, mostly
                │                    search + progress · JSON export           │  server components
                └──────────────────────────────────────────────────────────────┘

  Side channels:  refresh scheduler → L1    ·    yield monitor ← L2 (EPICS Stage 6)
```

| Layer | Exists today | Change |
|---|---|---|
| L0 Resolve | `lib/sources/itunes.ts`, `lib/handles.ts`, `CandidateList` | add PH slug, Wikidata id to identity |
| L1 Collect | `worker/`, `lib/sources/*`, `lib/queue/limiter.ts`, `lib/cache.ts` | `terms` on `Source`; artifact store (§4) |
| L2 Record | `events`, `metrics`, `source_runs`, `lib/audit.ts` | `artifact` ref on rows (§4) |
| L3 Derive | `lib/impact.ts`, `lib/insights.ts`, `lib/brief.ts`, `lib/compare.ts` | `channelOf`, `roleOf`, `playbook` (`REPORT.md` §3) |
| L4 Publish | — (`lib/demo.ts` is a hand-rolled version of it) | `buildReport`, `reports` table (§5) |
| L5 Surfaces | landing page, `Crawler`, `/compare` | report route, library index (§6) |

---

## 3. L1 — collectors

The `Source` interface in `lib/sources/registry.ts` is right and stays. One addition:

```ts
interface SourceTerms {
  reviewed: string;            // ISO date of the ToS review; missing → source may not ship
  commercial: "yes" | "no" | "licence-needed";
  aiUse: "yes" | "no" | "n/a"; // n/a while there is no model in the pipeline
  retentionDays: number | null;// null = keep; YouTube statistics ≈ 30
  attribution?: string;        // required credit line, rendered in coverage
}
interface Source { /* … */ terms: SourceTerms }
```

The source register (issue §7.9) is then the registry itself, and a test fails if any registered
source lacks `terms` — the same pattern as `tests/demo.test.ts`. Retention is enforced by a sweep
job reading `retentionDays`, not by policy.

**Rules that stay as they are:** one file per source; a coverage row on every outcome; `needs` /
`needsHandle` produce `blocked`, never `failed`; act only on 4xx (`httpStatus`); the global per-host
token bucket; no login bypass, no IP rotation, an honest User-Agent (`USER_AGENT` in `fetcher.ts`).

**Source roadmap** (from the previous review): Product Hunt → Reddit (apply now) → YouTube →
Wikimedia pageviews (large apps). Trends, GDELT, npm/PyPI parked. Similarweb-class vendors never
without a signed licence.

---

## 4. Evidence store — from cache to audit trail

**Today:** `http_cache` is keyed by URL. Immutable captures are kept forever, but live lookups
(iTunes, HN, GitHub) are overwritten when their TTL expires. So for those rows we can show the URL
but not what it said when we read it. That is fine for speed and not enough for a published claim
that may be challenged.

**Change:** add a content-addressed `artifacts` table beneath the cache.

```sql
CREATE TABLE artifacts (
  hash        text PRIMARY KEY,          -- sha256 of body
  url         text NOT NULL,
  source      text NOT NULL,
  status      int  NOT NULL,             -- a recorded 404 is evidence too
  fetched_at  timestamptz NOT NULL,
  body        text,                      -- null once retention expires; hash + url survive
  expires_at  timestamptz                -- from Source.terms.retentionDays
);
ALTER TABLE events  ADD COLUMN artifact text REFERENCES artifacts(hash);
ALTER TABLE metrics ADD COLUMN artifact text REFERENCES artifacts(hash);
```

- `http_cache` stays the speed layer (URL → latest body). `artifacts` is append-only (hash → body).
  A fetch writes both; identical bodies dedupe for free.
- The `Ctx` seam records which artifacts a `collect()` call read. The worker stamps each row's
  `artifact` — sources don't change. Rows store the reference, not the text.
- **Data minimisation (issue §7.5):** we keep bodies we parsed, not a crawl of the web, and the
  retention sweep nulls `body` while keeping the hash. The audit trail outlives the content.

`url` stays on `Event` — that is the human link. `artifact` is the machine proof.

---

## 5. L4 — the Report as a first-class object

**Today** `app/page.tsx` assembles brief, steps, insights and coverage from `DEMO`, and a live crawl
assembles them again in `Crawler.tsx`. There is no single object that *is* the report, so there is
nothing to version, publish, diff, or golden-test as a whole.

**Change:** one pure builder, one stored snapshot.

```ts
// lib/report.ts — pure, no I/O
export const REPORT_VERSION = 1;        // bump when derivation logic changes
export interface Report {
  version: number;
  as_of: string;
  app: AppIdentity;
  answer: { shape: string; coincided: string; unseen: string };   // REPORT §4.2
  playbook: ChannelRow[];                                         // REPORT §4.3
  series: Metric[];  basis: string;                               // REPORT §4.4
  moments: Step[];                                                // REPORT §4.5
  steps: Step[];                                                  // REPORT §4.6
  insights: Insights;                                             // REPORT §4.7
  coverage: Coverage[]; violations: Violation[];                  // REPORT §4.8
}
export function buildReport(crawl: CrawlResult, today: string): Report;
```

```sql
CREATE TABLE reports (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ios_id        text NOT NULL REFERENCES targets(ios_id),
  crawl_id      uuid NOT NULL REFERENCES crawls(id),
  version       int  NOT NULL,                 -- REPORT_VERSION that built it
  body          jsonb NOT NULL,                -- the Report
  review_status text NOT NULL DEFAULT 'draft', -- draft | approved | published | withdrawn
  published_at  timestamptz,
  note          text                           -- why this revision exists
);
```

What falls out of this:

- **Rebuild without recrawling.** Change `lib/impact.ts`, bump `REPORT_VERSION`, rebuild every
  report from stored rows. Free.
- **Corrections log** = the diff between consecutive published reports for an app, plus `note`.
  Right-of-reply text attaches as a `note` on the revision it caused.
- **Review queue** = `review_status = 'draft'`. Nothing is public until a human approves it
  (issue §3 stage 6; recommended for the first ~30).
- **Golden test** = `buildReport(demo-habitkit.json)` snapshot. `lib/demo.ts` becomes a call to
  `buildReport` and stops being a parallel assembly.

---

## 6. L5 — surfaces

| Route | Rendering | Content |
|---|---|---|
| `/` | static, prerendered | landing + the HabitKit report from fixtures (as today) |
| `/r/[slug]` | static per published report, revalidated on publish | the report, `REPORT.md` §4 |
| `/library` | static, revalidated on publish | published reports, freshness (`as_of`), "in research" |
| `/compare` | dynamic | age-aligned cohort, exists |
| `/research` | client island + polling | search → candidates → progress strip (exists as `Crawler`) |
| `/methodology`, `/corrections`, `/legal` | static | verdict definitions, corrections log, takedown, privacy, Impressum |
| `/api/r/[slug].json` | static | the `Report`, for export |

Public pages read only from `reports`, never from live crawl tables — so a half-finished crawl or an
unreviewed draft cannot leak into the library. Read before building routes:
`node_modules/next/dist/docs/` (AGENTS.md — this Next.js has breaking changes).

**Library-first (issue §10):** v1 `/research` is internal; the public sees only reviewed reports.
On-demand research for the public comes after precision is measured.

---

## 7. Analysis roadmap — what L3 is allowed to say, when

| Stage | Vocabulary | Requires | Status |
|---|---|---|---|
| **Observed** | picked up · steady · slowed · unmeasured, around a step | ≥2 readings within 120 days each side (`lib/impact.ts`) | ✅ today |
| **Channel rollup** | per-channel counts of the above | `channelOf`, `roleOf` | next |
| **Cohort-relative** | "faster than N of M peers at the same age" | ~10+ crawled peers per category | after library backfill |
| **Counterfactual** | "associated with +X% (interval)" vs peers without the event | dense series + donor pool + counsel review of wording | Phase 7, maybe never |

Each stage needs the one above it **and** enough data — the comparison pool literally is the
library, which is why library-first is also the analysis plan. A model never moves a claim up a row.

---

## 8. Operations

- **Refresh:** monthly moving-window recrawl per published report (E8: ~2s when cached), quarterly
  full rebuild. A refresh that changes a published claim creates a new `draft`, not a silent edit.
- **Yield monitor:** per-source event count per crawl vs historical mean, bands at 1σ/2σ/3σ
  (EPICS Stage 6). Coverage rows are the input; nothing new to collect.
- **Abuse / takedown contact** on every report; withdrawal sets `review_status = 'withdrawn'` and the
  route returns 410 with the reason.
- **Scale:** Postgres + `SKIP LOCKED` workers is sufficient well past the first thousand reports. The
  binding constraint is archive.org's per-IP throttle, not our compute — keep the per-host bucket
  conservative and lean on the immutable cache.

---

## 9. Build order

Each step ships on its own and keeps `npm test` green.

1. ✅ **`channelOf` + `roleOf`** (`lib/channels.ts`). Install thresholds are outcomes, not steps;
   releases without archived notes render as one quiet line.
2. ✅ **`lib/report.ts` + `buildReport`** — answer, playbook, basis, moments. `lib/demo.ts` and
   `readCrawl` both return it; `fixtures/golden/report-habitkit.json` snapshots the whole report.
3. ✅ **Report page redesign** (`components/ReportView.tsx`) to `REPORT.md` §4 order: answer → playbook → chart → moments → timeline
   → benchmarks → coverage.
4. **`terms` on `Source`** + register test; Product Hunt source.
5. **`reports` table**, review states, `/r/[slug]`, `/library`, `/methodology`, legal pages.
6. **`artifacts` store** + row references + retention sweep.
7. Reddit / YouTube as access arrives; library backfill (Phase 0's five apps first, then 50–100);
   cohort benchmarks.

Steps 1–3 are the product question; 4–6 are what make it publishable; 7 is scale.

---

## 10. Decisions this document takes

To be recorded in `DECISIONS.md`:

- **D2 answered:** faithful record + *observed* tier only. No worked/hurt vocabulary in v1.
- **D4:** channel is derived at read time, not stored — no schema change (Rule 5).
- **D5:** outcomes (threshold crossings) are not steps.
- **D6:** library-first; public pages serve reviewed snapshots only.
- **D7:** no LLM in the pipeline for v1; if narration is added it consumes `Report.answer` only.
