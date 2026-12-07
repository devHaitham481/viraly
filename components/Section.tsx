/**
 * A section with a real heading: title, one plain line of what it shows, and an optional control on
 * the right. Sections are anchored so the report's tab bar and "how to read this" links can jump to
 * them.
 */
export function Section({
  id,
  title,
  lead,
  aside,
  children,
}: {
  id?: string;
  title: string;
  lead?: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 pt-14">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="max-w-2xl">
          <h2 className="text-[19px] font-semibold tracking-[-0.015em]">{title}</h2>
          {lead && <p className="mt-1 text-[14px] leading-relaxed text-[var(--color-muted)]">{lead}</p>}
        </div>
        {aside}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  );
}
