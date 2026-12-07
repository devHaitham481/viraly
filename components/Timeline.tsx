import { Fragment } from "react";
import { daysBetween, gapLabel, type Impact, type Step, type Verdict } from "@/lib/impact";
import type { Event } from "@/lib/schema";
import { CHANNELS, channelOf, isBareRelease, isMaintenanceRelease } from "@/lib/channels";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shortDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return { day: `${Number(d)} ${MONTHS[Number(m) - 1]}`, year: y };
}

export const VERDICT: Record<Exclude<Verdict, "unknown">, { label: string; arrow: string; cls: string }> = {
  accelerated: {
    label: "Grew faster after",
    arrow: "↑",
    cls: "border-emerald-600/25 bg-emerald-600/8 text-emerald-800",
  },
  slowed: {
    label: "Grew slower after",
    arrow: "↓",
    cls: "border-[var(--color-accent)]/30 bg-[var(--color-accent)]/8 text-[var(--color-accent)]",
  },
  steady: {
    label: "No change after",
    arrow: "→",
    cls: "border-[var(--color-line)] bg-[var(--surface)] text-[var(--color-muted)]",
  },
};

export const rate = (v: number | null) => (v === null ? "—" : `${Math.round(v).toLocaleString("en-US")}/mo`);

/** A step is "theirs" when the product's own side did any part of it. */
const isTheirMove = (step: Step) => step.events.some((e) => e.by_founder);
const isLaunch = (step: Step) => step.events.some((e) => e.kind === "launch");

function Action({ event }: { event: Event }) {
  // A release with no archived notes has nothing to say beyond its number; a full row for it reads
  // as weight the evidence doesn't have.
  if (isMaintenanceRelease(event)) {
    return (
      <li className="text-xs text-[var(--color-muted)]">
        <a
          href={event.url}
          target="_blank"
          rel="noreferrer noopener"
          className="decoration-[var(--color-line)] underline-offset-4 hover:underline"
        >
          {event.title}
        </a>
        <span className="mx-1.5 opacity-40">·</span>
        {isBareRelease(event) ? "no release notes archived" : "maintenance notes only"}
      </li>
    );
  }
  return (
    <li>
      <a
        href={event.url}
        target="_blank"
        rel="noreferrer noopener"
        className="font-medium decoration-[var(--color-line)] underline-offset-4 hover:underline hover:decoration-[var(--color-ink)]"
      >
        {event.title}
      </a>
      <div className="mt-0.5 text-xs text-[var(--color-muted)]">
        {CHANNELS[channelOf(event)].label}
        <span className="mx-1.5 opacity-40">·</span>
        <span className="font-mono">{event.source}</span>
        {/* Named only when someone outside the product did it — "they shipped v1.2" needs no byline. */}
        {event.by && !event.by_founder && (
          <>
            <span className="mx-1.5 opacity-40">·</span>
            {event.by}
          </>
        )}
        {event.number !== null && (
          <>
            <span className="mx-1.5 opacity-40">·</span>
            {event.number.toLocaleString("en-US")}
          </>
        )}
      </div>
    </li>
  );
}

/**
 * The effect column.
 *
 * It never goes blank. Where a change is measurable it says so loudly; where it is not — the common
 * case, because archived captures land roughly every two months — it still states *where they were*,
 * which is the context that makes a step legible. An empty cell would read as "nothing happened".
 *
 * The weighting is the honest one: a measured verdict is a badge, an unmeasurable one is a whisper.
 * The previous version gave "effect not measurable" the same visual weight as a real finding, and
 * repeated down twenty rows it became the loudest thing in the timeline.
 */
function Effect({ impact }: { impact: Impact }) {
  const v = impact.verdict === "unknown" ? null : VERDICT[impact.verdict];

  return (
    <div className="mt-2 flex items-baseline gap-x-3 gap-y-1 md:mt-0 md:flex-col md:items-end md:text-right">
      {impact.ratings_at !== null && (
        <div className="shrink-0 tabular-nums">
          <span className="text-lg font-medium">{impact.ratings_at.toLocaleString("en-US")}</span>
          <span className="ml-1 text-xs text-[var(--color-muted)]">
            rating{impact.ratings_at === 1 ? "" : "s"}
          </span>
        </div>
      )}

      {v ? (
        <div className="md:mt-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${v.cls}`}
          >
            <span aria-hidden>{v.arrow}</span>
            {v.label}
          </span>
          <div className="mt-1 text-xs tabular-nums text-[var(--color-muted)]">
            new ratings: {rate(impact.velocity_before)} → {rate(impact.velocity_after)}
          </div>
        </div>
      ) : (
        <div className="text-xs text-[var(--color-muted)]/60 md:mt-1.5">
          {impact.reason?.startsWith("no growth data") ? "no growth data" : "can't tell"}
        </div>
      )}
    </div>
  );
}

/** The node on the spine. Filled when the product's own side did it, hollow when someone else did. */
function Node({ step }: { step: Step }) {
  if (isLaunch(step)) {
    return (
      <span
        aria-hidden
        className="absolute left-[calc(var(--rail)-5px)] top-[1.3rem] size-2.5 rounded-full bg-[var(--color-accent)] ring-4 ring-[var(--color-accent)]/15"
      />
    );
  }
  return (
    <span
      aria-hidden
      className={`absolute left-[calc(var(--rail)-3.5px)] top-[1.45rem] size-[7px] rounded-full ring-4 ring-[var(--surface)] ${
        isTheirMove(step)
          ? "bg-[var(--color-ink)]"
          : "border border-[var(--color-muted)] bg-[var(--surface)]"
      }`}
    />
  );
}

/** Shared by every row, so the spine lines up through dates, gaps and year markers alike. */
const RAIL = "[--rail:4.5rem] md:[--rail:5.5rem]";
const COLS = `grid ${RAIL} grid-cols-[var(--rail)_1fr] gap-x-4 md:grid-cols-[var(--rail)_1fr_9.5rem] md:gap-x-6`;

/**
 * A chronological timeline: what they did, and what it did to growth.
 *
 * Events are grouped into steps first (`buildSteps`). Two events three days apart share an identical
 * before/after window, so listing them separately shows one measurement twice and reads as two
 * independent confirmations.
 *
 * **Elapsed time is drawn, not just dated.** The previous version spaced every row equally, so
 * HabitKit's 468-day silence between registering the domain and shipping the app looked exactly
 * like a three-day gap — which erased the single most important fact about how it grew. Long gaps
 * now break the spine and say how long they ran.
 */
export function Timeline({ steps }: { steps: Step[] }) {
  if (steps.length === 0) {
    return (
      <p className="mt-3 text-sm text-[var(--color-muted)]">
        No events. Check the coverage report below — this may mean nothing happened, or that nothing
        was successfully looked at.
      </p>
    );
  }

  let lastYear = "";

  return (
    <div className="mt-4">
      <div
        className={`hidden pb-2 text-xs uppercase tracking-wide text-[var(--color-muted)] ${RAIL} md:grid md:grid-cols-[var(--rail)_1fr_9.5rem] md:gap-x-6`}
      >
        <span className="text-right">When</span>
        <span>What they did</span>
        <span className="text-right">Growth right after</span>
      </div>

      <ol>
        {steps.map((step, i) => {
          const { day, year } = shortDate(step.date);
          const newYear = year !== lastYear;
          lastYear = year;
          const gap = i > 0 ? gapLabel(daysBetween(steps[i - 1].date, step.date)) : null;

          return (
            <Fragment key={`${step.date}-${i}`}>
              {/* The spine keeps running through a gap, dashed — the period is unobserved, not absent. */}
              {gap && (
                <li className={`relative ${COLS}`}>
                  <span className="absolute left-[calc(var(--rail)-1px)] top-0 h-full border-l border-dashed border-[var(--color-line)]" />
                  <span />
                  <span className="py-3 text-xs italic text-[var(--color-muted)]">{gap}</span>
                </li>
              )}

              {newYear && (
                <li className={`sticky top-0 z-10 ${COLS} bg-[var(--surface)]/95 backdrop-blur`}>
                  <span className="absolute left-[calc(var(--rail)-0.5px)] top-0 h-full w-px bg-[var(--color-line)]" />
                  <span className="pr-3.5 py-2 text-right text-sm font-semibold tabular-nums">{year}</span>
                  <span />
                </li>
              )}

              <li
                className={`relative ${COLS} py-4 after:absolute after:bottom-0 after:left-[calc(var(--rail)+1rem)] after:right-0 after:h-px after:bg-[var(--color-line)] last:after:hidden`}
              >
                <span
                  aria-hidden
                  className="absolute left-[calc(var(--rail)-0.5px)] top-0 h-full w-px bg-[var(--color-line)]"
                />
                <Node step={step} />

                <div
                  className="whitespace-nowrap pr-3.5 pt-0.5 text-right text-xs tabular-nums text-[var(--color-muted)] md:text-sm"
                  title={step.approximate ? "approximate — inferred, not stated" : "exact date"}
                >
                  {step.approximate && <span aria-hidden className="mr-0.5 opacity-60">~</span>}
                  {day}
                </div>

                <ul className="space-y-3 text-sm">
                  {step.events.map((e, n) => (
                    <Action key={n} event={e} />
                  ))}
                </ul>

                <div className="col-start-2 md:col-start-3 md:row-start-1">
                  <Effect impact={step.impact} />
                </div>
              </li>
            </Fragment>
          );
        })}
      </ol>

      <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-muted)]">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-[7px] rounded-full bg-[var(--color-ink)]" /> their own move
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-[7px] rounded-full border border-[var(--color-muted)]" /> someone else
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2 rounded-full bg-[var(--color-accent)]" /> launch
        </span>
        <span>~ an inferred date, not a stated one</span>
      </p>
    </div>
  );
}
