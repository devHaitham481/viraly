import type { ChannelRow, PlaybookGroup, Report } from "@/lib/report";
import type { Event } from "@/lib/schema";
import { CHANNELS, FAMILIES, channelOf, roleOf, type Family } from "@/lib/channels";
import { UBIQUITOUS } from "@/lib/audit";

/**
 * The playbook — what they did, grouped by channel, and what growth did around it (`REPORT.md` §4.3).
 *
 * The rows arrive already ordered by strength of evidence. The headings say what each group can
 * honestly claim, and the last column is the one that matters most: a channel with nothing in it
 * means "nothing found" only when something looked. Otherwise it means we don't know, and the row
 * says `?` instead of `—`.
 */

const GROUP: Record<PlaybookGroup, string> = {
  pickup: "Growth rose around these",
  measured: "Checked against growth — no clear rise",
  unmeasured: "They did this — too few snapshots to tell",
  nothing_found: "We looked — nothing found",
  not_looked: "Not checked",
};

const LOOKED: Record<ChannelRow["looked"], { mark: string; label: string; cls: string }> = {
  yes: { mark: "✓", label: "yes", cls: "text-emerald-700" },
  partial: { mark: "◐", label: "partly", cls: "text-amber-700" },
  no: { mark: "✗", label: "no", cls: "text-[var(--color-accent)]" },
};

const year = (d: string | null) => d?.slice(0, 4) ?? "";

/** `?` when nothing looked, `—` when something looked and found nothing. Never a bare 0. */
function count(n: number, looked: ChannelRow["looked"]) {
  if (n > 0) return <span className="tabular-nums">{n}</span>;
  return <span className="text-[var(--color-muted)]">{looked === "no" ? "?" : "—"}</span>;
}

function Growth({ row }: { row: ChannelRow }) {
  const { accelerated, steady, slowed, unknown } = row.verdicts;
  if (accelerated + steady + slowed + unknown === 0) {
    return <span className="text-[var(--color-muted)]">—</span>;
  }
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      {accelerated > 0 && <span className="font-medium text-emerald-800">↑ {accelerated} grew faster</span>}
      {steady > 0 && <span>→ {steady} no change</span>}
      {slowed > 0 && <span className="text-[var(--color-accent)]">↓ {slowed} grew slower</span>}
      {unknown > 0 && <span className="text-[var(--color-muted)]">{unknown} can&rsquo;t tell</span>}
      {row.presence >= UBIQUITOUS && (
        <span
          className="text-xs text-[var(--color-muted)]"
          title="This channel has a move between most pairs of readings, so coinciding with a change in growth says nothing about it."
        >
          happens between almost every pair of snapshots ({Math.round(row.presence * 100)}%) — can&rsquo;t be singled out
        </span>
      )}
      {row.shared > 0 && (
        <span
          className="text-xs text-[var(--color-muted)]"
          title="At least one measured step also involved another channel. The readings can't separate them."
        >
          shares a move with another channel
        </span>
      )}
    </span>
  );
}

function Row({ row, events }: { row: ChannelRow; events: Event[] }) {
  const looked = LOOKED[row.looked];
  const span = row.first ? (year(row.first) === year(row.last) ? year(row.first) : `${year(row.first)}–${year(row.last)}`) : "";

  return (
    <li className="border-t border-[var(--color-line)] py-3 text-sm md:grid md:grid-cols-[11rem_5rem_5rem_1fr_9rem] md:gap-x-4">
      <div>
        <div className="font-medium">{row.label}</div>
        {span && <div className="text-xs tabular-nums text-[var(--color-muted)]">{span}</div>}
      </div>

      <div className="mt-1 flex gap-4 md:contents">
        <div className="md:mt-0">
          <span className="text-xs text-[var(--color-muted)] md:hidden">by them </span>
          {count(row.theirs, row.looked)}
        </div>
        <div className="md:mt-0">
          <span className="text-xs text-[var(--color-muted)] md:hidden">by others </span>
          {count(row.world, row.looked)}
        </div>
      </div>

      <div className="mt-1 md:mt-0">
        <Growth row={row} />
      </div>

      <div className="mt-1 md:mt-0">
        <span className={looked.cls}>
          <span className="text-xs text-[var(--color-muted)] md:hidden">checked? </span>
          <span aria-hidden>{looked.mark}</span> {looked.label}
        </span>
        {row.unseen.length > 0 && (
          <ul className="mt-0.5 text-xs text-[var(--color-muted)]">
            {row.unseen.map((u) => (
              <li key={u.source}>
                <span className="font-mono">{u.source}</span>: {u.why.replace(/^blocked: /, "")}
              </li>
            ))}
          </ul>
        )}
      </div>

      {events.length > 0 && (
        <details className="group mt-2 md:col-span-5 md:col-start-1">
          <summary className="cursor-pointer list-none text-xs text-[var(--color-muted)] hover:text-[var(--color-ink)]">
            <span className="inline-block transition-transform group-open:rotate-90" aria-hidden>›</span>{" "}
            {events.length} move{events.length === 1 ? "" : "s"}
          </summary>
          <ul className="mt-2 space-y-1 border-l border-[var(--color-line)] pl-3">
            {events.map((e, i) => (
              <li key={i} className="flex gap-3">
                <span className="shrink-0 font-mono text-xs tabular-nums text-[var(--color-muted)]">{e.date}</span>
                <a
                  href={e.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="decoration-[var(--color-line)] underline-offset-4 hover:underline"
                >
                  {e.title}
                </a>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

export function Playbook({ report }: { report: Pick<Report, "playbook" | "events"> }) {
  const groups = new Map<PlaybookGroup, ChannelRow[]>();
  for (const row of report.playbook) groups.set(row.group, [...(groups.get(row.group) ?? []), row]);

  const eventsFor = (row: ChannelRow) =>
    report.events.filter((e) => roleOf(e) === "action" && channelOf(e) === row.channel);

  return (
    <section className="mt-10">
      <h2 className="text-sm font-medium text-[var(--color-muted)]">What they did, channel by channel</h2>
      <p className="mt-1 text-sm text-[var(--color-muted)]">
        &ldquo;Grew faster&rdquo; means new ratings came in faster right after a move than before it.
        That&rsquo;s timing, not proof the move was the reason.
      </p>

      <div className="mt-4 hidden text-xs uppercase tracking-wide text-[var(--color-muted)] md:grid md:grid-cols-[11rem_5rem_5rem_1fr_9rem] md:gap-x-4">
        <span>Channel</span>
        <span>By them</span>
        <span>By others</span>
        <span>Growth right after</span>
        <span>Did we check?</span>
      </div>

      {[...groups].map(([group, rows]) => {
        // Channels nothing public can show get one line per family, not a row of question marks each.
        const blind = group === "not_looked" ? rows.filter((r) => CHANNELS[r.channel].sources.length === 0) : [];
        const shown = rows.filter((r) => !blind.includes(r));
        return (
          <div key={group} className="mt-4">
            {shown.length > 0 && (
              <>
                <h3 className="pb-1 text-xs font-semibold">{GROUP[group]}</h3>
                <ul>
                  {shown.map((row) => (
                    <Row key={row.channel} row={row} events={eventsFor(row)} />
                  ))}
                </ul>
              </>
            )}
            {blind.length > 0 && <Blind rows={blind} />}
          </div>
        );
      })}
    </section>
  );
}

/**
 * What public data can't show. Said plainly and grouped the way founders think about channels, so a
 * reader sees at a glance that "no short videos here" means "we can't see short videos", not "they
 * made none".
 */
function Blind({ rows }: { rows: ChannelRow[] }) {
  const byFamily = new Map<Family, ChannelRow[]>();
  for (const r of rows) {
    const f = CHANNELS[r.channel].family;
    byFamily.set(f, [...(byFamily.get(f) ?? []), r]);
  }
  return (
    <div className="mt-6 rounded-lg border border-dashed border-[var(--color-line)] p-4 text-sm">
      <h3 className="text-xs font-semibold">Can&rsquo;t be seen from public data</h3>
      <p className="mt-1 text-[var(--color-muted)]">
        These may well have mattered — we just can&rsquo;t check them. Nothing here means they weren&rsquo;t used.
      </p>
      <dl className="mt-3 space-y-2">
        {[...byFamily].map(([family, rs]) => (
          <div key={family} className="sm:grid sm:grid-cols-[11rem_1fr] sm:gap-x-4">
            <dt className="text-xs uppercase tracking-wide text-[var(--color-muted)]">{FAMILIES[family]}</dt>
            <dd>
              {rs.map((r, i) => (
                <span key={r.channel}>
                  {i > 0 && <span className="text-[var(--color-muted)]"> · </span>}
                  {r.label}
                  {CHANNELS[r.channel].blind && (
                    <span className="text-xs text-[var(--color-muted)]"> ({CHANNELS[r.channel].blind})</span>
                  )}
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
