import type { Report } from "@/lib/report";
import { longDate } from "@/lib/text";

/**
 * Who the report is about, the way a product page opens: the real app icon, name, developer, and
 * links out to the store and the site. The previous frame was a coloured dot and the domain.
 */
export function ReportHeader({ report, compact = false }: { report: Report; compact?: boolean }) {
  const { app } = report;
  const checked = report.coverage.filter((c) => c.status === "ok" || c.status === "partial" || c.status === "empty").length;
  const who = app.developer ?? app.founder;

  return (
    <header className="flex flex-wrap items-start gap-x-5 gap-y-4">
      {app.artwork ? (
        // A remote store asset; next/image would need the host allow-listed for one icon.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={app.artwork}
          alt=""
          width={compact ? 48 : 64}
          height={compact ? 48 : 64}
          className={`${compact ? "size-12 rounded-xl" : "size-16 rounded-2xl"} shrink-0 border border-[var(--color-line)] shadow-[var(--shadow-card)]`}
        />
      ) : (
        <div className={`${compact ? "size-12 rounded-xl" : "size-16 rounded-2xl"} grid shrink-0 place-items-center bg-[var(--color-ink)] text-xl font-semibold text-white`}>
          {app.name.charAt(0)}
        </div>
      )}

      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-[var(--color-muted)]">Growth report</p>
        <h1 className={`${compact ? "text-xl" : "text-2xl sm:text-[28px]"} font-semibold leading-tight tracking-[-0.02em]`}>
          {app.name}
        </h1>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-[var(--color-muted)]">
          {who && <span className="whitespace-nowrap">{who}</span>}
          {who && app.domain && <span aria-hidden className="text-[var(--color-subtle)]">·</span>}
          {app.domain && (
            <a href={`https://${app.domain}`} target="_blank" rel="noreferrer noopener" className="whitespace-nowrap hover:text-[var(--color-ink)]">
              {app.domain} ↗
            </a>
          )}
          {app.store_url && (
            <>
              <span aria-hidden className="text-[var(--color-subtle)]">·</span>
              <a href={app.store_url} target="_blank" rel="noreferrer noopener" className="whitespace-nowrap hover:text-[var(--color-ink)]">
                App Store ↗
              </a>
            </>
          )}
        </p>
      </div>

      {!compact && (
        <div className="w-full text-[13px] leading-relaxed text-[var(--color-muted)] sm:w-auto sm:text-right">
          <div>
            Data as of <span className="font-medium text-[var(--color-ink)]">{longDate(report.as_of)}</span>
          </div>
          <div>
            {checked} of {report.coverage.length} sources answered
          </div>
        </div>
      )}
    </header>
  );
}
