# Decisions

Agents append open questions here and **keep working** under a stated assumption.
Blocking is reserved for questions where proceeding either way would be unsafe or would waste the work.

Format: question · assumption taken · what changes if the answer differs · who/when answered.

---

## Open

### D2 — Faithful record, or judgement?
- **Assumption taken:** faithful record for v1. Deferred to E-late (PRD §11.2).
- **If different:** changes how v1 words its output, not what it collects.
- **Status:** unanswered, non-blocking.

### D8 — TikTok, Reels and Reddit through a "free social API" (Monid), or not?
- **Assumption taken:** not. Monid (monid.ai, reviewed 2026-12-08) resells third-party scrapers —
  litescrape says "every call scrapes the source live"; tikhub's TikTok list includes request-signing
  endpoints that look like a reverse-engineered client. Its terms make us comply with per-provider
  terms that are not published anywhere (`/legal` is a 404), limit storing results to what those
  unpublished terms allow, and make us indemnify Monid. Sample data is rounded ("12M") with relative
  dates ("9d ago"); history depth is not stated.
- **Instead:** TikTok from archived profile pages (`lib/sources/tiktok.ts`, locked to one account id —
  `@getcalai` belonged to three); YouTube via the official Data API (needs a key); Reddit via its
  official API (needs a registered app, and an answer on commercial use).
- **If different:** a production source would need those provider terms in writing first, and a
  §7.2 review row per platform.
- **Status:** recommendation taken 2026-12-08; open for the user to overrule.

---

## Answered

### D1 — Apps-only for v1, or companies and websites too?
- **Assumption taken:** apps-only. Every cheap win found in research (JSON-LD ratings, archived store
  pages, version history, iTunes identity resolution) is app-specific.
- **If different:** `metrics` needs a web-mode variant (Trends, landing-page self-claims, headcount);
  identity resolution loses its strongest signal; PRD §11.4 becomes blocking.
- **Status:** unanswered. Contradicts the audience breadth in PRD §3.
- **Answered:** 2026-09-11 — recommendation accepted.

### D3 — Disambiguation UX: show candidates, or auto-pick top match?
- **Assumption taken:** show candidates. Cost of being wrong is an entire timeline about the wrong
  product, and the impostor HabitKit proves it is a live hazard.
- **If different:** E0's gate changes.
- **Status:** unanswered, blocks E0.
- **Answered:** 2026-09-11 — recommendation accepted.

_(none yet)_
