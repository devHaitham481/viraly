import type { Report } from "@/lib/report";
import { Answer } from "./Answer";
import { StatStrip } from "./StatStrip";
import { Section } from "./Section";
import { Playbook } from "./Playbook";
import { GrowthStory } from "./GrowthStory";
import { Path } from "./Path";
import { Plays } from "./Plays";
import { Timeline } from "./Timeline";
import { InsightsPanel } from "./Insights";
import { CoverageReport } from "./CoverageReport";
import { ReportHeader } from "./ReportHeader";
import { KeyFacts } from "./KeyFacts";

/**
 * One report, laid out as a product page (`REPORT.md` §4):
 *
 *   header (icon, name, developer, links) · section tabs ·
 *   the numbers · the answer beside key facts · the story (curve + channel lanes) · the path ·
 *   channels (receipts) · what you could copy · every move · more numbers · how to read this
 *
 * One column, full width: the story chart needs the room, and the right-hand column is kept free
 * for the question sidebar.
 *
 * Rendered by the report route and by a live crawl alike, so the two can't drift. While a crawl is
 * still running, the parts that summarise stay hidden: a summary of half the sources is a confident
 * claim about the whole.
 */

const TABS = [
  ["overview", "Overview"],
  ["growth", "Growth"],
  ["path", "Path"],
  ["channels", "Channels"],
  ["plays", "What to copy"],
  ["timeline", "Timeline"],
  ["method", "How to read this"],
] as const;

export function ReportView({
  report,
  complete = true,
  queueAhead,
  header = true,
}: {
  report: Report;
  complete?: boolean;
  queueAhead?: number;
  /** The live crawl page draws its own identity card above; the report route wants this one. */
  header?: boolean;
}) {
  // A report that failed its own checks shows its evidence and the failures, never its conclusions.
  const summarise = complete && report.withheld.length === 0;
  const years = report.steps.length
    ? `${report.steps[0].date.slice(0, 4)}–${report.steps.at(-1)!.date.slice(0, 4)}`
    : "";
  const tabs = TABS.filter(([id]) => summarise || id === "growth" || id === "timeline" || id === "method");

  return (
    <div>
      {header && <ReportHeader report={report} />}

      <nav
        aria-label="Report sections"
        className="sticky top-0 z-20 -mx-4 mt-6 border-b border-[var(--color-line)] bg-[var(--color-paper)]/90 px-4 backdrop-blur sm:mx-0 sm:px-0"
      >
        <ul className="flex gap-1 overflow-x-auto text-[13px] font-medium">
          {tabs.map(([id, label]) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="block whitespace-nowrap border-b-2 border-transparent px-3 py-3 text-[var(--color-muted)] hover:border-[var(--color-line-strong)] hover:text-[var(--color-ink)]"
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <div className="mt-8">
        <div className="min-w-0">
          {complete && report.withheld.length > 0 && <Withheld report={report} />}

          {summarise && (
            <div id="overview" className="scroll-mt-24 space-y-5">
              <StatStrip report={report} />
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                <Answer report={report} />
                <KeyFacts report={report} />
              </div>
            </div>
          )}

          {report.events.length > 0 && (
            <Section
              id="growth"
              title="The story on one line"
              lead={<>The curve is App Store ratings, a dot for every snapshot. Each lane below it is one kind of channel, with every move they made there. A green chip means growth rose right after it &mdash; timing, not proof.</>}
            >
              <GrowthStory report={summarise ? report : { ...report, moments: [] }} />
            </Section>
          )}

          {summarise && (
            <Section id="path" title="From stranger to paying user" lead="Each step a new user takes, and what public data shows of it. A step we can't see is marked, not guessed.">
              <Path report={report} />
            </Section>
          )}

          {summarise && (
            <Section
              id="channels"
              title="What they did, channel by channel"
              lead={<>The real pages behind every move, each with where we found it and when. &ldquo;Growth rose&rdquo; means new ratings came in faster right after a move than before it.</>}
            >
              <Playbook report={report} />
            </Section>
          )}

          {summarise && (
            <Section id="plays" title="What you could copy" lead={`The channels ${report.app.name} worked, strongest evidence first — what they did, and how you could try it.`}>
              <Plays report={report} />
            </Section>
          )}

          <Section id="timeline" title="Every move, in order" lead={summarise ? report.attribution : undefined}>
            <details className="group overflow-hidden rounded-xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-card)]" open={!summarise}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm hover:bg-[var(--color-paper)]">
                <span className="font-medium">
                  {report.events.length} moves
                  {years && <span className="font-normal text-[var(--color-muted)]"> · {years}</span>}
                </span>
                <span className="rounded-md border border-[var(--color-line)] px-2.5 py-1 text-xs font-medium">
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
            <Section title="More numbers">
              <div className="rounded-xl border border-[var(--color-line)] bg-white px-5 pb-5 pt-1 shadow-[var(--shadow-card)]">
                <InsightsPanel insights={report.insights} name={report.app.name} bare />
              </div>
            </Section>
          )}

          <Section id="method" title="How to read this">
            <div className="rounded-xl border border-[var(--color-line)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-6">
              <div className="max-w-2xl space-y-3 text-[15px] leading-relaxed">
                {summarise && <p>{report.brief.caveat}</p>}
                {/* The caveat above already says how many moves we could check; don't say it twice. */}
                {summarise && (
                  <p>{report.answer.unseen.split(/(?<=\.)\s+/).filter((s) => !/^We could check/.test(s)).join(" ")}</p>
                )}
                <p className="text-[var(--color-muted)]">{report.basis}</p>
                {summarise && report.brief.paragraphs.length > 0 && (
                  <details className="group">
                    <summary className="cursor-pointer list-none font-medium hover:underline">
                      <span className="inline-block transition-transform group-open:rotate-90" aria-hidden>›</span> The whole story in sentences
                    </summary>
                    <div className="mt-3 space-y-2.5 text-[var(--color-muted)]">
                      {report.brief.paragraphs.map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                    </div>
                  </details>
                )}
              </div>
              <CoverageReport coverage={report.coverage} queueAhead={queueAhead} violations={report.violations} />
            </div>
            <p className="mt-6 text-xs text-[var(--color-muted)]">
              Independent research from public sources, as of {report.as_of}. Not affiliated with or
              endorsed by {report.app.name}. Every row links to the page it came from.
            </p>
          </Section>
        </div>

      </div>
    </div>
  );
}

/**
 * In place of the answer when the report broke its own invariants. Says which, plainly — a reader is
 * better served by "this failed a check" than by a confident summary we already know is wrong.
 */
function Withheld({ report }: { report: Report }) {
  const errors = report.violations.filter((v) => v.level === "error");
  return (
    <section className="rounded-xl border border-[var(--color-accent)]/30 bg-white p-6 shadow-[var(--shadow-card)]">
      <h2 className="text-[19px] font-semibold text-[var(--color-accent)]">Summary withheld</h2>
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
