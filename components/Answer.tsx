import type { Report } from "@/lib/report";

/**
 * The answer, in two sentences a person reads at a glance.
 *
 * It used to give equal weight to a five-sentence list of what we couldn't see, so the longest thing
 * above the fold was a caveat. The limits haven't gone anywhere: the one that changes how to read
 * the page (data that starts years late, or channels nobody can see) stays here in a single line,
 * and the rest lives once, in full, under "How to read this".
 */
export function Answer({ report }: { report: Pick<Report, "app" | "answer" | "brief"> }) {
  const { app, answer } = report;
  // Of the "what we couldn't see" sentences, only the ones that change how to read the answer.
  const keyLimit = answer.unseen
    .split(/(?<=\.)\s+/)
    .filter((s) => /first snapshot|can't be seen from public data/.test(s))
    .join(" ");

  return (
    <section className="mt-10">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-accent)]">
        How {app.name} got its users
      </p>
      <h2 className="mt-2 max-w-3xl font-[family-name:var(--font-display)] text-[2rem] leading-[1.15] tracking-tight text-balance sm:text-[2.5rem]">
        {answer.shape}
      </h2>
      <p className="mt-4 max-w-2xl text-lg leading-relaxed">
        {answer.coincided} <span className="text-[var(--color-muted)]">That&rsquo;s timing, not proof.</span>
      </p>
      <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-[var(--color-muted)]">
        {keyLimit && <>{keyLimit} </>}
        <a href="#how-to-read" className="whitespace-nowrap underline decoration-[var(--color-line)] underline-offset-4 hover:decoration-[var(--color-ink)]">
          How to read this ↓
        </a>
      </p>
    </section>
  );
}
