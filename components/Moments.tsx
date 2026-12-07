import type { Report } from "@/lib/report";
import type { Step } from "@/lib/impact";
import { CHANNELS, channelOf, roleOf } from "@/lib/channels";
import { rate, VERDICT } from "./Timeline";

/**
 * Key moments — the 4–6 steps worth reading first (`REPORT.md` §4.5).
 *
 * The selection is made in `lib/report.ts` by rule, not here and not by a model: measured changes,
 * then launches, the first pricing move, repositionings. A card shows what happened and what the
 * readings did, and when they can't say, it says why.
 */

const MAX_EVENTS = 3;

function when(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
}

function Card({ step }: { step: Step }) {
  const channels = [...new Set(step.events.filter((e) => roleOf(e) === "action").map(channelOf))];
  const shown = step.events.slice(0, MAX_EVENTS);
  const more = step.events.length - shown.length;
  const { impact } = step;
  const v = impact.verdict === "unknown" ? null : VERDICT[impact.verdict];

  return (
    <li className="flex flex-col rounded-lg border border-[var(--color-line)] bg-white p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-sm font-medium tabular-nums">
          {step.approximate && <span className="opacity-60" title="approximate — inferred, not stated">~</span>}
          {when(step.date)}
        </span>
        <span className="flex flex-wrap gap-1">
          {channels.map((c) => (
            <span key={c} className="rounded-full border border-[var(--color-line)] px-2 py-0.5 text-xs text-[var(--color-muted)]">
              {CHANNELS[c].label}
            </span>
          ))}
        </span>
      </div>

      <ul className="mt-3 flex-1 space-y-1.5 text-sm">
        {shown.map((e, i) => (
          <li key={i}>
            <a
              href={e.url}
              target="_blank"
              rel="noreferrer noopener"
              className="decoration-[var(--color-line)] underline-offset-4 hover:underline"
            >
              {e.title}
            </a>
          </li>
        ))}
        {more > 0 && <li className="text-xs text-[var(--color-muted)]">and {more} more in the timeline</li>}
      </ul>

      <div className="mt-3 border-t border-[var(--color-line)] pt-2.5 text-xs text-[var(--color-muted)]">
        {impact.ratings_at !== null && (
          <span className="mr-3">
            <span className="text-sm font-medium tabular-nums text-[var(--color-ink)]">
              {impact.ratings_at.toLocaleString("en-US")}
            </span>{" "}
            {impact.ratings_at === 1 ? "rating" : "ratings"} at the time
          </span>
        )}
        {v ? (
          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium ${v.cls}`}>
            {v.arrow} {v.label} · {rate(impact.velocity_before)} → {rate(impact.velocity_after)}
          </span>
        ) : (
          <span>can&rsquo;t tell — {impact.reason}</span>
        )}
      </div>
    </li>
  );
}

export function Moments({ report }: { report: Pick<Report, "moments"> }) {
  if (report.moments.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="text-sm font-medium text-[var(--color-muted)]">Moments worth a look</h2>
      <p className="mt-1 text-sm text-[var(--color-muted)]">
        The launch, every move followed by a change in growth, the first price change, and headline
        rewrites. Picked by a fixed rule, not by hand.
      </p>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2">
        {report.moments.map((s) => (
          <Card key={s.date} step={s} />
        ))}
      </ol>
    </section>
  );
}
