import type { Report } from "@/lib/report";

/**
 * The question, answered in three lines (`REPORT.md` §4.2).
 *
 * Shape, where growth coincided, what we couldn't see — in that order, at equal weight, because a
 * reader who takes the second line without the third has read a causal claim we never made. The
 * longer prose summary is still here, one click down: it is evidence for the answer, not the answer.
 */
export function Answer({ report }: { report: Pick<Report, "app" | "answer" | "brief"> }) {
  const { app, answer, brief } = report;

  return (
    <section className="mt-10 rounded-xl border border-[var(--color-line)] bg-white p-4 sm:p-6">
      <h2 className="text-xs uppercase tracking-wide text-[var(--color-muted)]">
        How {app.name} got its users
      </h2>

      <p className="mt-2 text-xl font-semibold leading-snug tracking-tight text-balance">
        {answer.shape}
      </p>

      <dl className="mt-4 grid gap-4 text-[15px] leading-relaxed sm:grid-cols-2 sm:gap-6">
        <div className="border-t border-[var(--color-line)] pt-3">
          <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">
            What came right before growth
          </dt>
          <dd className="mt-1">{answer.coincided}</dd>
        </div>
        <div className="border-t border-[var(--color-line)] pt-3">
          <dt className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted)]">
            What we couldn&rsquo;t see
          </dt>
          <dd className="mt-1">{answer.unseen}</dd>
        </div>
      </dl>

      {brief.paragraphs.length > 0 && (
        <details className="group mt-5 border-t border-[var(--color-line)] pt-3 text-sm">
          <summary className="cursor-pointer list-none text-[var(--color-muted)] hover:text-[var(--color-ink)]">
            <span className="inline-block transition-transform group-open:rotate-90" aria-hidden>›</span>{" "}
            Read the full story
          </summary>
          <div className="mt-3 space-y-2.5 text-[15px] leading-relaxed">
            {brief.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
            <p className="text-[var(--color-muted)]">{brief.caveat}</p>
          </div>
        </details>
      )}
    </section>
  );
}
