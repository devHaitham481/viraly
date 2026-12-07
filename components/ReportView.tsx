import type { Report } from "@/lib/report";
import { Answer } from "./Answer";
import { Playbook } from "./Playbook";
import { GrowthChart } from "./GrowthChart";
import { Moments } from "./Moments";
import { Timeline } from "./Timeline";
import { InsightsPanel } from "./Insights";
import { CoverageReport } from "./CoverageReport";

/**
 * One report, in the order that makes the argument (`REPORT.md` §4): the answer, the channels, the
 * curve, the moments worth reading, the full record, the benchmarks, and what was looked at.
 *
 * Rendered by the landing page's worked example and by a live crawl alike, so the two can't drift.
 * While a crawl is still running, the parts that summarise — answer, playbook, moments, benchmarks
 * — stay hidden: a summary of half the sources is a confident claim about the whole, and the
 * missing half is usually the slow archive that holds most of the growth data.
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
  return (
    <>
      {complete && report.withheld.length > 0 && <Withheld report={report} />}
      {summarise && <Answer report={report} />}
      {summarise && <Playbook report={report} />}

      {report.metrics.length > 0 && (
        <section className="mt-10">
          <h2 className="text-sm font-medium text-[var(--color-muted)]">Growth</h2>
          <GrowthChart metrics={report.metrics} events={report.events} basis={report.basis} />
          {report.metrics.filter((m) => m.metric === "ios_rating_count").length < 3 && (
            <p className="mt-2 text-xs text-[var(--color-muted)]">
              Only a live reading so far — the dated series comes from archived App Store pages.
            </p>
          )}
        </section>
      )}

      {summarise && <Moments report={report} />}

      <section className="mt-10">
        <h2 className="text-sm font-medium text-[var(--color-muted)]">Everything they did, in order</h2>
        {summarise && <p className="mt-1 text-sm text-[var(--color-muted)]">{report.attribution}</p>}
        <Timeline steps={report.steps} />
      </section>

      {summarise && <InsightsPanel insights={report.insights} name={report.app.name} />}

      <CoverageReport coverage={report.coverage} queueAhead={queueAhead} violations={report.violations} />

      <p className="mt-8 border-t border-[var(--color-line)] pt-4 text-xs text-[var(--color-muted)]">
        Independent research from public sources, as of {report.as_of}. Not affiliated with or
        endorsed by {report.app.name}. Every row links to the page it came from.
      </p>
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
    <section className="mt-10 rounded-xl border border-[var(--color-accent)]/40 bg-white p-4 sm:p-6">
      <h2 className="text-xs uppercase tracking-wide text-[var(--color-accent)]">Summary withheld</h2>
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
        {errors.length > 8 && <li>and {errors.length - 8} more in the coverage report</li>}
      </ul>
    </section>
  );
}
