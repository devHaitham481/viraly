import type { Report } from "@/lib/report";
import { CHANNELS } from "@/lib/channels";
import { fmtInt, longDate } from "@/lib/text";

/**
 * The facts a reader keeps glancing back at, pinned beside the report on wide screens — the way a
 * company profile keeps founded / HQ / funding in a side panel while the story scrolls.
 */
export function KeyFacts({ report }: { report: Report }) {
  const i = report.insights;
  const registered = report.events.find((e) => e.source === "rdap" && e.by_founder);
  const firstSite = report.events.find((e) => e.source === "wayback" && e.by_founder);
  const pricing = i.current_pricing
    .map((p) => `$${p.price}${p.period === "lifetime" ? " once" : `/${{ week: "wk", month: "mo", year: "yr" }[p.period] ?? p.period}`}`)
    .join(", ");
  const answered = report.coverage.filter((c) => c.status === "ok" || c.status === "partial" || c.status === "empty").length;
  const blind = report.playbook.filter((r) => r.looked === "no" && CHANNELS[r.channel].sources.length === 0).length;

  const rows: [string, string][] = [];
  if (i.launch_date) rows.push(["Launched", longDate(i.launch_date)]);
  if (registered) rows.push(["Domain registered", longDate(registered.date)]);
  else if (firstSite) rows.push(["Website first seen", longDate(firstSite.date)]);
  if (report.app.developer ?? report.app.founder) rows.push(["Developer", (report.app.developer ?? report.app.founder)!]);
  if (pricing) rows.push(["Cheapest plans", pricing]);
  if (i.engagement) rows.push(["Google Play installs", i.engagement.installs]);
  if (i.feature_releases) rows.push(["Feature updates seen", fmtInt(i.feature_releases)]);
  rows.push(["Sources answered", `${answered} of ${report.coverage.length}`]);

  return (
    <aside className="rounded-xl border border-[var(--color-line)] bg-white p-5 shadow-[var(--shadow-card)]">
      <h2 className="text-[13px] font-semibold">Key facts</h2>
      <dl className="mt-3 divide-y divide-[var(--color-line)] text-[13px]">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt className="text-[var(--color-muted)]">{k}</dt>
            <dd className="tabular text-right font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {blind > 0 && (
        <p className="mt-3 rounded-lg bg-[var(--color-paper)] p-3 text-xs leading-relaxed text-[var(--color-muted)]">
          {blind} channels — paid creators, influencer deals, ads and more — can&rsquo;t be seen from public
          data.{" "}
          <a href="#method" className="font-medium text-[var(--color-ink)] underline-offset-2 hover:underline">
            What that means
          </a>
        </p>
      )}
    </aside>
  );
}
