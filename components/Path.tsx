import type { Report } from "@/lib/report";
import { buildPath } from "@/lib/story";

/**
 * Stranger to paying user in five stages, each saying what public data shows of it — or that it
 * shows nothing. "Not seen" is drawn as plainly as "seen": a stage we can't see into is a fact about
 * our view, not about their product.
 */
export function Path({ report }: { report: Report }) {
  const stages = buildPath(report);
  return (
    <ol className="grid overflow-hidden rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-card)] sm:grid-cols-5">
      {stages.map((s, i) => (
        <li
          key={s.stage}
          className={`relative flex flex-col gap-3 border-[var(--color-line)] p-5 max-sm:border-b max-sm:last:border-b-0 sm:border-r sm:last:border-r-0 ${
            s.seen ? "" : "bg-[repeating-linear-gradient(45deg,var(--color-paper)_0_6px,#fff_6px_12px)]"
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-[11px] text-[var(--color-subtle)]">0{i + 1}</span>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider ${
                s.seen ? "bg-[var(--color-up)]/10 text-[var(--color-up)]" : "bg-[var(--color-paper)] text-[var(--color-muted)] ring-1 ring-inset ring-[var(--color-line)]"
              }`}
            >
              {s.seen ? "Seen" : "Not seen"}
            </span>
          </div>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em]">{s.stage}</h3>
          {s.items.length > 0 && (
            <ul className="space-y-1.5 text-[13px] leading-snug">
              {s.items.map((it, k) => (
                <li key={k}>
                  {it.url ? (
                    <a href={it.url} target="_blank" rel="noreferrer noopener" className="underline decoration-[var(--color-line-strong)] underline-offset-[3px] hover:decoration-[var(--color-ink)]">
                      {it.text}
                    </a>
                  ) : (
                    it.text
                  )}
                </li>
              ))}
            </ul>
          )}
          {s.note && <p className="text-[12.5px] leading-snug text-[var(--color-muted)]">{s.note}</p>}
          {i < stages.length - 1 && (
            <span
              aria-hidden
              className="absolute -right-3 top-1/2 z-10 hidden size-6 -translate-y-1/2 place-items-center rounded-full border border-[var(--color-line)] bg-white text-[12px] text-[var(--color-muted)] sm:grid"
            >
              →
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
