import type { Report } from "@/lib/report";

/**
 * The answer, as the first thing on the page after the header: one headline, one sentence on what
 * came right before growth, and the one limit that changes how to read it. Everything else about
 * limits lives once, in full, under "How to read this".
 */
export function Answer({
  report,
  methodHref = "#method",
}: {
  report: Pick<Report, "app" | "answer" | "brief">;
  /** Where "how to read this" points; the landing page's preview links into the full report. */
  methodHref?: string;
}) {
  const { app, answer } = report;
  const keyLimit = answer.unseen
    .split(/(?<=\.)\s+/)
    .filter((s) => /first snapshot|can't be seen from public data/.test(s))
    .join(" ");

  return (
    <section className="rounded-xl border border-[var(--color-line)] bg-white p-6 shadow-[var(--shadow-card)] sm:p-8">
      <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--color-accent)]">
        <span className="size-1.5 rounded-full bg-[var(--color-accent)]" />
        How {app.name} got its users
      </div>
      <h2 className="mt-3 max-w-3xl text-[26px] font-semibold leading-[1.2] tracking-[-0.025em] text-balance sm:text-[32px]">
        {answer.shape}
      </h2>
      <p className="mt-4 max-w-3xl text-[17px] leading-relaxed text-[#3f3f46]">{answer.coincided}</p>
      <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-[var(--color-line)] pt-4 text-[13px] text-[var(--color-muted)]">
        <span className="rounded-full border border-[var(--color-line)] bg-[var(--color-paper)] px-2.5 py-0.5 font-medium text-[var(--color-ink)]">
          Timing, not proof
        </span>
        {keyLimit && <span className="max-w-2xl">{keyLimit}</span>}
        <a href={methodHref} className="ml-auto font-medium text-[var(--color-ink)] underline-offset-4 hover:underline">
          How to read this →
        </a>
      </div>
    </section>
  );
}
