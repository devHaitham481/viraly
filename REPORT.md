# The Report

**Status:** proposed · **Date:** 2026-10-06 · **Worked example:** HabitKit (`fixtures/golden/demo-habitkit.json`)

What one Viraly report contains, in what order, and why. This is the product; `ARCHITECTURE.md` is
the machine that produces it.

---

## 1. The question it answers

> **How did this product get its users? Which channels and techniques coincided with growth, which
> didn't, and how do we know?**

Three parts, and the report must answer all three for a first-time reader without scrolling past the
fold:

1. **The shape** — how fast, from when, to where.
2. **The channels** — what they did, grouped by channel, and what growth did around it.
3. **The evidence and its limits** — every claim links out; every gap says whether it is a quiet
   period or a hole in what we could see.

### What the report deliberately does not say (D2)

- **No causal claims.** The strongest word is *coincided*. Readings are ~43 days apart (HabitKit
  median) and events closer than that cannot be separated. "Worked" / "hurt" are reserved for a
  future comparison-pool method (`ARCHITECTURE.md` §7) and are not in the v1 vocabulary.
- **No downloads, revenue or MAU.** No public source has them. Review counts and install brackets are
  labelled as proxies everywhere they appear.
- **No statements about people.** Actions and dates, never competence.

This is a legal control as much as an honesty one: a dated, linked record about a named company is
low exposure; "paid acquisition failed" is not.

---

## 2. The data, ranked by value

Not all collected data earns space. Ranked by how directly it answers §1:

| Tier | Data | Answers | Today |
|---|---|---|---|
| **A — the spine** | iOS rating-count series, Play install brackets + review count, launch date, first public trace | the shape; every "coincided" judgement depends on it | ✅ 21 iOS readings, 11 Play brackets |
| **A** | Milestones (time to 100 / 1k / 10k, as brackets), year one, growth early vs recent | "am I failing or is this normal?" | ✅ |
| **B — founder moves** | Launches (store, PH, Show HN), repositionings, pricing changes, notable releases, own content, community posts | the channels — what they actually did | ⚠ PH and Reddit missing |
| **C — the world's response** | Third-party mentions, podcasts, press, review videos | which channels got picked up | ⚠ HN + podcasts only |
| **D — context** | Shipping cadence, rating quality, site structure, pages taken down | texture; rarely the answer | ✅ |
| **Thin** | Feature releases whose notes weren't archived — a version number and a date | cadence only — 11 of HabitKit's 16 releases | one quiet line each (§4.6) |

**Implication:** the strongest data (Tier A) is the outcome, and the thinnest (Tier C) is the most
interesting. Collector work should go to B and C (Product Hunt, Reddit, YouTube); report work should
stop spending rows on D and thin rows.

---

## 3. Two derived dimensions the report needs

Both are **pure functions over existing rows**, computed at read time. Neither is stored and neither
touches `lib/schema.ts` (Rule 5).

### 3.1 Channel — `channelOf(event)`

`kind` says what sort of move it was; `channel` says *which growth lever* it pulled. The list follows
the Distribution Map (LLMpreneur, 2026), which tagged 104 founder interviews against 31 channels —
their names, because founders use them — grouped into their five families plus the moves that sit
next to growth. Full list and source map: `lib/channels.ts`.

| Family | Channels | What can see them today |
|---|---|---|
| Content and search | blog and SEO content · programmatic SEO · free tools · App Store SEO · YouTube · short videos · ChatGPT answers | blog, site structure, store pages; YouTube needs a key; short videos and AI answers: nothing public |
| Creators and audience | founder's audience · paid UGC creators · influencer deals · partnerships · affiliates and referrals · podcasts and press | podcasts, site structure, GitHub; creator deals are private |
| Paid ads | Meta ads · TikTok ads · Google / Apple search ads · other | nothing yet (ad libraries not connected) |
| Communities and outreach | Product Hunt / Show HN · Reddit · communities · email list · cold outreach | HN; Product Hunt and Reddit need keys; the rest are private |
| Built into the product | word of mouth · platform app stores | HN mentions |
| Product, pricing and message | product releases · pricing and paywall · landing-page message | store pages, Wayback — **our strongest evidence** |

Every channel maps to the sources that could have seen it, or to a plain reason nobody can
(`blind`: "creator deals are private"). That is what lets the report separate *we checked and
found nothing* from *this can't be seen from public data* — the second is most of the creator and
paid channels, which the Distribution Map ranks as the biggest highways for mobile apps.

### 3.2 Event role — action vs outcome

`playstore` currently emits "Play installs passed 100,000+" as a `product_change` event, so it becomes a
step and gets an impact verdict — and in the HabitKit demo it is one of only two steps marked
*accelerated*. An outcome coinciding with growth is circular. Outcomes must render as **markers on the
growth curve**, not as steps on the timeline. `roleOf(event)` → `action | outcome | context`.

---

## 4. Report structure

Order is the argument: answer first, evidence after, method last.

### 4.1 Header

App name and icon (icon subject to brand review), store links, **"as of" date**, a one-line
coverage score (`8 of 10 sources answered`), and the non-affiliation line:
*Independent research from public sources. Not affiliated with or endorsed by {name}.*

### 4.2 The answer — three lines

Generated deterministically by `lib/brief.ts`, restructured into exactly three slots:

| Slot | Rule | HabitKit |
|---|---|---|
| **Shape** | pre-launch length, year one, recent growth multiple | *16 months public before launch. Slow for a year, then 11× faster.* |
| **Where growth coincided** | channels with ≥1 measured pickup, inseparable neighbours named | *The one measurable pickup (Oct 2024) came with a blog post and a feature release in the same fortnight — the data can't separate them.* |
| **What we can't see** | measurable share + biggest coverage hole | *7 of 28 steps have readings either side. Reddit, Product Hunt and paid ads weren't checked.* |

Optionally rewritten into prose by a model given only these sentences (`lib/narrative.ts`, PRD §11.2) —
it may reorder and smooth, never add a number.

### 4.3 The playbook — by channel

The core new block. One row per channel, built from §3.1 and the existing per-step impacts:

```
Channel          What they did                     World response     Growth around it          Looked?
──────────────── ───────────────────────────────── ────────────────── ───────────────────────── ────────────
content          4 posts, press kit, changelog      —                  1 pickup* · 1 slowed† · 3 unmeasured   ✓ blog, site
product          16 releases, every ~8 wk (5 big)   —                  1 pickup* · 3 slowed† · rest unmeas.   ✓ App Store
store            4 listing rewrites, 2023–24        —                  1 steady · 2 unmeasured   ✓ App Store
positioning      4 headline changes                 —                  unmeasured                ✓ Wayback
pricing          freemium Feb 2024, 3 price moves   —                  unmeasured                ✓ App Store
earned_media     —                                  4 podcasts         1 steady · 2 unmeasured   ✓ podcasts
word_of_mouth    —                                  1 HN thread        unmeasured                ◐ HN only
launch_platforms ?                                  ?                  —                         ✗ PH: no token
community        ?                                  ?                  —                         ✗ Reddit: 403
paid             ?                                  ?                  —                         ✗ needs browser
* † same step (Oct 2024 / Feb 2023) — the data can't separate content from product there
```

Counts above are from the recorded HabitKit crawl, excluding the "Play installs passed 100,000+"
outcome step (§3.2). It is the honest picture: **one measurable pickup, shared by two channels.**

Rules:

- **Order:** channels with a measured pickup → measured, no change → used but unmeasurable → looked,
  found nothing → **not looked**. Never alphabetical, never by volume.
- **"Looked, found nothing" and "didn't look" are different rows.** `?` means we have no idea;
  `—` means we checked and there is nothing. This is the coverage principle applied per channel, and
  it is the column that keeps an empty row from reading as "they didn't do this".
- **Growth around it** counts *steps*, not events, so one measurement isn't counted twice; a step
  that touches two channels is marked `*` in both.
- Verdict words come from `lib/impact.ts` unchanged: *picked up · steady · slowed · unmeasured* —
  statements about our readings, defined on the methodology page.
- Each cell expands to the underlying events with evidence links.

This is the issue's "What worked / What didn't / Too thin to call", rewritten so every word is
something the data supports.

### 4.4 Growth curve

Existing `GrowthChart`, plus:
- **Basis line generated from what was plotted:** *"App Store rating count (21 archived readings,
  ~6 weeks apart) and Play install brackets. A proxy for users, not a count."*
- Outcome markers (§3.2) on the curve; action markers coloured by channel along the axis.
- Readings drawn as dots, so the gaps between them are visible — the chart must not interpolate
  confidence it doesn't have.

### 4.5 Key moments — 4 to 6 cards

The steps a reader should actually look at, chosen **by rule, not by model**:
1. every step with a measured verdict other than `steady`;
2. the store launch and any PH / Show HN launch;
3. the first pricing change and every repositioning;
4. capped at 6, in date order.

Each card: date, channel chips, the events with links, ratings at the time, velocity before → after
(or the reason it's unmeasured).

### 4.6 Full timeline

Existing `Timeline` (steps, elapsed time, `gapLabel`), with three changes:
- **Releases without archived notes** render as one quiet line (*"Version 1.4.0 released · no
  release notes archived"*). They are feature releases — `appstore.ts` already drops maintenance
  versions — so they stay on the timeline; there is just nothing to say about them. ✅ done
- **Filter:** their moves / the world / everything (`by_founder`, already in the schema).
- Outcomes removed from the step list (§3.2), shown on the chart instead. ✅ done — HabitKit goes
  from 28 steps to 26, and from 2 pickups to 1.

### 4.7 Benchmarks

Existing `Insights`: milestones as brackets (*1,000 ratings between month 28 and 34*), year one,
release cadence, pricing history, rating quality, Android review rate as a range. Plus, once the
library has peers: **position against the cohort at the same age** (`/compare`, age-aligned).

### 4.8 Coverage and method

Per source: status, note, what it could have seen (from §3.1's map). Sampling density stated in
words. Audit invariants passed. Link to the methodology page and the corrections log for this
report. Report version and the builder version that produced it.

---

## 5. Acceptance — the report is done when

1. A first-time reader can say, from §4.2–4.3 alone, **which channel coincided with growth, which
   didn't, and which we couldn't check.** (Ten-second test, extended.)
2. No row says or implies cause. Grep the rendered output for *caused, drove, led to, worked, failed*.
3. Every non-`?` cell resolves to events with fetched URLs.
4. A channel with no events is never shown without its "Looked?" status.
5. The report is a pure function of a stored crawl: rebuilding it from the same rows gives identical
   output (golden-tested, like `demo-habitkit.json` today).
6. Across any five reports, at least one channel row reads *unmeasured* or *steady*. If everything
   picks up, `lib/impact.ts` is broken.
