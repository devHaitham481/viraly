import type { ChannelRow, Report } from "@/lib/report";
import type { Event } from "@/lib/schema";
import { CHANNELS, FAMILIES, FAMILY_COLORS, SOURCE_NAMES, isMaintenanceRelease, type Family } from "@/lib/channels";
import { displayTitle } from "@/lib/display";
import { LANE_ORDER, channelEvents, growthLine } from "@/lib/story";
import { longDate } from "@/lib/text";
import { FamilyTabs } from "./FamilyTabs";

/**
 * What they did, channel by channel (`REPORT.md` §4.3), as receipts: for each channel they used, the
 * real artefacts — the release note, the archived page, the podcast — each stamped with where it came
 * from and when, and linked. Grouped by family in tabs; the last tab is what we can't see, so it is
 * one click away rather than a footnote.
 */

const TONE = {
  up: "border-[var(--color-up)]/20 bg-[var(--color-up)]/[0.07] text-[var(--color-up)]",
  down: "border-[var(--color-down)]/20 bg-[var(--color-down)]/[0.07] text-[var(--color-down)]",
  flat: "border-[var(--color-line)] bg-[var(--color-paper)] text-[var(--color-ink)]",
  none: "border-[var(--color-line)] bg-white text-[var(--color-muted)]",
};

/** Up to two artefacts that say something: the newest telling move, and the first one. */
function receipts(events: Event[]): Event[] {
  const telling = events.filter((e) => !isMaintenanceRelease(e));
  const pool = telling.length ? telling : events;
  const out = [pool.at(-1)!];
  if (pool.length > 1) out.push(pool[0]);
  return out;
}

const isArchive = (url: string) => /web\.archive\.org/.test(url);

function Receipt({ e }: { e: Event }) {
  return (
    <a
      href={e.url}
      target="_blank"
      rel="noreferrer noopener"
      title={e.title}
      className="group/r block rounded-xl border border-[var(--color-line)] bg-[var(--color-paper)] p-3.5 transition hover:border-[var(--color-line-strong)] hover:bg-white"
    >
      <div className="flex items-center justify-between gap-3 font-mono text-[10.5px] uppercase tracking-wider text-[var(--color-subtle)]">
        <span className="truncate">{SOURCE_NAMES[e.source] ?? e.source}</span>
        <span className="tabular shrink-0">{longDate(e.date)}</span>
      </div>
      <p className="mt-1.5 text-[14px] leading-snug text-[var(--color-ink)]">{displayTitle(e)}</p>
      <div className="mt-2 flex items-center justify-between text-[11.5px] text-[var(--color-muted)]">
        <span>{e.by_founder ? "By them" : `By ${e.by ?? "others"}`}</span>
        <span className="font-medium group-hover/r:text-[var(--color-ink)]">{isArchive(e.url) ? "Archived copy ↗" : "Open ↗"}</span>
      </div>
    </a>
  );
}

function Card({ row, events }: { row: ChannelRow; events: Event[] }) {
  const n = row.theirs + row.world;
  const g = growthLine(row);
  const who = row.theirs && row.world ? `${row.theirs} by them · ${row.world} by others` : row.world ? "All by others" : "All by them";
  return (
    <li className="flex flex-col rounded-2xl border border-[var(--color-line)] bg-white p-5 shadow-[var(--shadow-card)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[16px] font-semibold leading-snug tracking-[-0.01em]">{CHANNELS[row.channel].label}</h3>
          <p className="mt-0.5 text-[13px] text-[var(--color-muted)]">{who}</p>
        </div>
        <span className="tabular shrink-0 rounded-md bg-[var(--color-paper)] px-2 py-1 text-[13px] font-semibold">{n}</span>
      </div>

      <div className="mt-4 space-y-2.5">
        {receipts(events).map((e, i) => (
          <Receipt key={i} e={e} />
        ))}
      </div>

      <div className="mt-auto pt-4">
        <span className={`inline-flex items-start gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium leading-snug ${TONE[g.tone]}`}>{g.text}</span>
        {row.looked === "partial" && row.unseen.length > 0 && <p className="mt-2 text-xs text-[var(--color-muted)]">Only partly checked.</p>}
        {events.length > 2 && (
          <details className="group mt-3 text-sm">
            <summary className="cursor-pointer list-none text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]">
              <span className="inline-block transition-transform group-open:rotate-90" aria-hidden>›</span> All {events.length} moves
            </summary>
            <ul className="mt-2 space-y-1.5">
              {[...events].reverse().map((e, i) => (
                <li key={i} className="flex gap-3 text-xs">
                  <span className="w-[5.5rem] shrink-0 tabular-nums text-[var(--color-muted)]">{longDate(e.date)}</span>
                  <a href={e.url} target="_blank" rel="noreferrer noopener" title={e.title} className="underline-offset-4 hover:underline">
                    {displayTitle(e)}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </li>
  );
}

export function Playbook({ report }: { report: Pick<Report, "playbook" | "events"> }) {
  const used = report.playbook.filter((r) => r.theirs + r.world > 0);
  const hidden = report.playbook.filter((r) => r.looked === "no" || r.theirs + r.world === 0);

  const tabs: Parameters<typeof FamilyTabs>[0]["tabs"] = LANE_ORDER.flatMap((family) => {
    const rows = used.filter((r) => CHANNELS[r.channel].family === family);
    if (rows.length === 0) return [];
    return [
      {
        id: family,
        label: FAMILIES[family],
        color: FAMILY_COLORS[family],
        count: rows.reduce((s, r) => s + r.theirs + r.world, 0),
        panel: (
          <ul className="grid gap-4 md:grid-cols-2">
            {rows.map((row) => (
              <Card key={row.channel} row={row} events={channelEvents(report, row.channel)} />
            ))}
          </ul>
        ),
      },
    ];
  });
  tabs.push({ id: "unseen", label: "What we can't see", count: hidden.length, panel: <Unseen rows={hidden} /> });

  return <FamilyTabs tabs={tabs} />;
}

/**
 * Every channel with nothing on it, sorted into the three different kinds of nothing — so "no short
 * videos here" reads as "we didn't check" or "we can't see", never as "they made none".
 */
function Unseen({ rows }: { rows: ChannelRow[] }) {
  const blind = rows.filter((r) => r.looked === "no" && CHANNELS[r.channel].sources.length === 0);
  const skipped = rows.filter((r) => r.looked === "no" && CHANNELS[r.channel].sources.length > 0);
  const empty = rows.filter((r) => r.looked !== "no");

  const byFamily = new Map<Family, ChannelRow[]>();
  for (const r of blind) {
    const f = CHANNELS[r.channel].family;
    byFamily.set(f, [...(byFamily.get(f) ?? []), r]);
  }

  return (
    <div className="grid gap-4 md:grid-cols-[2fr_1fr]">
      <div className="rounded-2xl border border-dashed border-[var(--color-line-strong)] bg-[repeating-linear-gradient(45deg,var(--color-paper)_0_6px,#fff_6px_12px)] p-5 text-sm">
        <h3 className="text-[15px] font-semibold">Can&rsquo;t be seen from public data</h3>
        <p className="mt-1 text-[var(--color-muted)]">These may well have mattered — nothing public records them. Nothing here means they weren&rsquo;t used.</p>
        <dl className="mt-4 space-y-2.5">
          {[...byFamily].map(([family, rs]) => (
            <div key={family} className="rounded-lg bg-white/80 p-2.5 sm:grid sm:grid-cols-[11rem_1fr] sm:gap-x-4">
              <dt className="flex items-center gap-2 text-xs font-semibold text-[var(--color-muted)]">
                <span className="size-2 rounded-full" style={{ background: FAMILY_COLORS[family] }} />
                {FAMILIES[family]}
              </dt>
              <dd className="mt-1 sm:mt-0">
                {rs.map((r, i) => (
                  <span key={r.channel}>
                    {i > 0 && <span className="text-[var(--color-muted)]"> · </span>}
                    {r.label}
                    {CHANNELS[r.channel].blind && <span className="text-xs text-[var(--color-muted)]"> ({CHANNELS[r.channel].blind})</span>}
                  </span>
                ))}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="space-y-4">
        {skipped.length > 0 && (
          <div className="rounded-2xl border border-[var(--color-line)] bg-white p-5 text-sm shadow-[var(--shadow-card)]">
            <h3 className="text-[14px] font-semibold">Not checked this time</h3>
            <ul className="mt-2 space-y-1.5">
              {skipped.map((r) => (
                <li key={r.channel}>
                  {r.label}
                  {r.unseen[0] && <span className="block text-xs text-[var(--color-muted)]">{r.unseen[0].why.replace(/^blocked: /, "")}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {empty.length > 0 && (
          <div className="rounded-2xl border border-[var(--color-line)] bg-white p-5 text-sm shadow-[var(--shadow-card)]">
            <h3 className="text-[14px] font-semibold">Looked, found nothing</h3>
            <p className="mt-2">{empty.map((r) => r.label).join(" · ")}</p>
          </div>
        )}
      </div>
    </div>
  );
}
