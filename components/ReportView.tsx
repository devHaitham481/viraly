import type { Report } from "@/lib/report";
import { Answer } from "./Answer";
import { StatStrip } from "./StatStrip";
import { Section } from "./Section";
import { Playbook } from "./Playbook";
import { GrowthChart } from "./GrowthChart";
import { Timeline } from "./Timeline";
import { InsightsPanel } from "./Insights";
import { CoverageReport } from "./CoverageReport";

/**
 * One report, laid out as a page someone reads top to bottom (`REPORT.md` §4):
 *
 *   the numbers · the answer · 01 growth, with the moments that matter marked on it ·
 *   02 what they did, channel by channel · 03 every move, in order (folded) · 04 more numbers ·
 *   05 how to read this — every caveat, said once, plus what we checked.
 *
 * The first version stacked the same parts in grey 14px labels, repeated its caveats in six places
 * and put the numbers at the bottom. The content is unchanged; the order, the hierarchy and how
 * often each limit is said are what changed.
 *
 * Rendered by the landing page's worked example and by a live crawl alike, so the two can't drift.
 * While a crawl is still running, the parts that summarise stay hidden: a summary of half the
 * sources is a confident claim about the whole.
 */
export function ReportView({
  report,
  complete = true,
  queueAhead,
}: {
  report: Report;
  complete?: boolean;
  queueAhead?: number;
}) {
  // A report that failed its own checks shows its evidence and the failures, never its conclusions.
  const summarise = complete && report.withheld.length === 0;
  const years = report.steps.length
    ? `${report.steps[0].date.slice(0, 4)}–${report.steps.at(-1)!.date.slice(0, 4)}`
    : "";

  return (
    <>
      {complete && report.withheld.length > 0 && <Withheld report={report} />}

      {summarise && (
        <div className="mt-8">
          <StatStrip report={report} />
        </div>
      )}
      {summarise && <Answer report={report} />}

      {report.metrics.length > 0 && (
        <Section
          n={1}
          title="Growth, and what came before it"
          lead="App Store ratings over time. The numbered points are the moments worth a look: the launch, every move followed by a change in growth, the first price change and headline rewrites."
        >
          <GrowthChart
            metrics={report.metrics}
            events={report.events}
            moments={summarise ? report.moments : []}
            basis={report.basis}
          />
          {report.metrics.filter((m) => m.metric === "ios_rating_count").length < 3 && (
            <p className="mt-2 text-xs text-[var(--color-muted)]">
              Only a live reading so far — the dated series comes from archived App Store pages.
            </p>
          )}
        </Section>
      )}

      {summarise && (
        <Section
          n={2}
          title="What they did, channel by channel"
          lead={<>Each card is a channel they used, with one real example. &ldquo;Growth rose&rdquo; means new ratings came in faster right after a move than before it.</>}
        >
          <Playbook report={report} />
        </Section>
      )}

      <Section n={3} title="Every move, in order" lead={summarise ? report.attribution : undefined}>
        <details className="group rounded-xl border border-[var(--color-line)] bg-white" open={!summarise}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-medium hover:bg-[var(--color-paper)]">
            <span>
              {report.events.length} moves{years && <span className="font-normal text-[var(--color-muted)]"> · {years}</span>}
            </span>
            <span className="text-xs font-normal text-[var(--color-muted)]">
              <span className="group-open:hidden">Show all</span>
              <span className="hidden group-open:inline">Hide</span>
            </span>
          </summary>
          <div className="border-t border-[var(--color-line)] px-3 pb-4 sm:px-5">
            <Timeline steps={report.steps} />
          </div>
        </details>
      </Section>

      {summarise && (
        <Section n={4} title="More numbers">
          <InsightsPanel insights={report.insights} name={report.app.name} bare />
        </Section>
      )}

      <Section n={summarise ? 5 : 4} id="how-to-read" title="How to read this">
        <div className="max-w-2xl space-y-3 text-[15px] leading-relaxed">
          {summarise && <p>{report.brief.caveat}</p>}
          {/* The caveat above already says how many moves we could check; don't say it twice. */}
          {summarise && <p>{report.answer.unseen.split(/(?<=\.)\s+/).filter((s) => !/^We could check/.test(s)).join(" ")}</p>}
          <p className="text-[var(--color-muted)]">{report.basis}</p>
          {summarise && report.brief.paragraphs.length > 0 && (
            <details className="group">
              <summary className="cursor-pointer list-none text-[var(--color-muted)] hover:text-[var(--color-ink)]">
                <span className="inline-block transition-transform group-open:rotate-90" aria-hidden>›</span> The whole story in sentences
              </summary>
              <div className="mt-3 space-y-2.5">
                {report.brief.paragraphs.map((p, i) => (
                  <p key={i}>{p}</p>
                ))}
              </div>
            </details>
          )}
        </div>
        <CoverageReport coverage={report.coverage} queueAhead={queueAhead} violations={report.violations} />
        <p className="mt-8 border-t border-[var(--color-line)] pt-4 text-xs text-[var(--color-muted)]">
          Independent research from public sources, as of {report.as_of}. Not affiliated with or
          endorsed by {report.app.name}. Every row links to the page it came from.
        </p>
      </Section>
    </>
  );
}

/**
 * In place of the answer when the report broke its own invariants. Says which, plainly — a reader is
 * better served by "this failed a check" than by a confident summary we already know is wrong.
 */
function Withheld({ report }: { report: Report }) {
  const errors = report.violations.filter((v) => v.level === "error");
  return (
    <section className="mt-10 rounded-xl border border-[var(--color-accent)]/40 bg-white p-5 sm:p-6">
      <h2 className="font-[family-name:var(--font-display)] text-2xl text-[var(--color-accent)]">Summary withheld</h2>
      <p className="mt-2 text-[15px] leading-relaxed">
        Something in this report doesn&rsquo;t add up — it failed {errors.length} of our own
        check{errors.length === 1 ? "" : "s"} — so we&rsquo;re not showing a summary. The timeline and sources
        below are what we found; read them with the same caution.
      </p>
      <ul className="mt-3 space-y-1 text-sm text-[var(--color-muted)]">
        {errors.slice(0, 8).map((v, i) => (
          <li key={i}>
            <span className="font-mono text-xs">{v.rule}</span> — {v.detail}
          </li>
        ))}
        {errors.length > 8 && <li>and {errors.length - 8} more in the sources list below</li>}
      </ul>
    </section>
  );
}
