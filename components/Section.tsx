/**
 * A numbered section with a real heading.
 *
 * Every section used to open with a 14px grey label the size of its own captions, so the page read
 * as one undivided wall. A number, a serif title and one plain line of what it shows give the eye a
 * place to land and a reason to read on.
 */
export function Section({
  n,
  id,
  title,
  lead,
  children,
}: {
  n?: number;
  id?: string;
  title: string;
  lead?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="mt-16 scroll-mt-6">
      <div className="max-w-2xl">
        {n !== undefined && (
          <span className="font-mono text-xs text-[var(--color-muted)]">{String(n).padStart(2, "0")}</span>
        )}
        <h2 className="mt-1 font-[family-name:var(--font-display)] text-[1.75rem] leading-tight tracking-tight">
          {title}
        </h2>
        {lead && <p className="mt-2 text-[15px] leading-relaxed text-[var(--color-muted)]">{lead}</p>}
      </div>
      <div className="mt-6">{children}</div>
    </section>
  );
}
