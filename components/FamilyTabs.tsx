"use client";

import { useState, type ReactNode } from "react";

/**
 * Tabs over server-rendered panels. Every panel is in the HTML (hidden, not absent), so the content
 * is there for search, print and no-JS readers; the client only chooses which one shows.
 */
export function FamilyTabs({
  tabs,
}: {
  tabs: { id: string; label: string; count?: number; color?: string; panel: ReactNode }[];
}) {
  const [active, setActive] = useState(tabs[0]?.id);
  return (
    <div>
      <div role="tablist" aria-label="Channel families" className="flex w-fit max-w-full gap-1 overflow-x-auto rounded-full border border-[var(--color-line)] bg-white p-1 shadow-[var(--shadow-card)]">
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              aria-controls={`panel-${t.id}`}
              onClick={() => setActive(t.id)}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                on ? "bg-[var(--color-ink)] text-white" : "text-[var(--color-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]"
              }`}
            >
              {t.color && <span className="size-2 rounded-full" style={{ background: t.color }} />}
              {t.label}
              {t.count !== undefined && <span className={`tabular text-[11.5px] ${on ? "text-white/60" : "text-[var(--color-subtle)]"}`}>{t.count}</span>}
            </button>
          );
        })}
      </div>
      {tabs.map((t) => (
        <div key={t.id} id={`panel-${t.id}`} role="tabpanel" hidden={t.id !== active} className="mt-5">
          {t.panel}
        </div>
      ))}
    </div>
  );
}
