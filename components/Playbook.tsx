import type { ChannelRow, Report } from "@/lib/report";
import type { Event } from "@/lib/schema";
import { CHANNELS, FAMILIES, FAMILY_COLORS, channelOf, isMaintenanceRelease, roleOf, type Family } from "@/lib/channels";
import { displayTitle } from "@/lib/display";
import { longDate } from "@/lib/text";
import { UBIQUITOUS } from "@/lib/audit";

/**
 * What they did, channel by channel (`REPORT.md` §4.3) — one card per channel they actually used.
 *
 * It was a five-column table of small text ("↑ 1 grew faster · ↓ 1 grew slower · 14 can't tell")
 * that nobody could scan. A card shows what a founder asks of a channel: how much they did, one real
 * example from their own history, and in plain words whether growth moved after it. The rows still
 * arrive ordered by strength of evidence; the honesty rules are the same, only said once each.
 */

const year = (d: string | null) => d?.slice(0, 4) ?? "";

/** One sentence for what growth did after this channel's moves. Never stronger than the readings. */
function growthLine(row: ChannelRow): { text: string; tone: "up" | "down" | "flat" | "none" } {
  const { accelerated: up, slowed: down, steady } = row.verdicts;
  const checked = up + down + steady;
  if (row.presence >= UBIQUITOUS) {
    return { text: "Happens between almost every pair of snapshots, so it can't be singled out", tone: "none" };
  }
  if (checked === 0) return { text: "Too few snapshots around these to tell", tone: "none" };
  const of = (n: number) => (checked === 1 ? "the one we could check" : `${n} of ${checked} we could check`);
  if (up > down) return { text: `Growth rose right after ${of(up)}`, tone: "up" };
  if (down > up) return { text: `Growth slowed right after ${of(down)}`, tone: "down" };
  if (up > 0) return { text: `Mixed: growth rose after ${up}, slowed after ${down}`, tone: "flat" };
  return { text: `No change in growth after ${of(steady)}`, tone: "flat" };
}

const TONE = {
  up: "bg-emerald-600/10 text-emerald-800",
  down: "bg-[var(--color-accent)]/10 text-[var(--color-accent)]",
  flat: "bg-[var(--color-ink)]/5 text-[var(--color-ink)]",
  none: "bg-[var(--color-ink)]/[0.03] text-[var(--color-muted)]",
};

/** The move that best shows what this channel looked like for them: a recent one that says something. */
function example(events: Event[]): Event | undefined {
  const telling = events.filter((e) => !isMaintenanceRelease(e));
  return (telling.length ? telling : events).at(-1);
}

function Card({ row, events }: { row: ChannelRow; events: Event[] }) {
  const info = CHANNELS[row.channel];
  const color = FAMILY_COLORS[info.family];
  const n = row.theirs + row.world;
  const span = row.first ? (year(row.first) === year(row.last) ? year(row.first) : `${year(row.first)}–${year(row.last)}`) : "";
  const g = growthLine(row);
  const ex = example(events);
  const who = row.theirs && row.world ? `${row.theirs} by them, ${row.world} by others` : row.world ? "by others" : "by them";

  return (
    <li className="flex flex-col rounded-xl border border-[var(--color-line)] bg-white p-5">
      <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
        <span className="size-2 rounded-full" style={{ background: color }} />
        {FAMILIES[info.family]}
      </div>
      <h3 className="mt-2 font-[family-name:var(--font-display)] text-xl leading-snug">{info.label}</h3>
      <p className="mt-0.5 text-sm text-[var(--color-muted)]">
        {n} move{n === 1 ? "" : "s"} · {who}
        {span && <> · {span}</>}
      </p>

      {ex && (
        <blockquote className="mt-4 border-l-2 pl-3 text-sm leading-snug" style={{ borderColor: color }}>
          <a
            href={ex.url}
            target="_blank"
            rel="noreferrer noopener"
            title={ex.title}
            className="decoration-[var(--color-line)] underline-offset-4 hover:underline"
          >
            {displayTitle(ex)}
          </a>
          <div className="mt-1 text-xs text-[var(--color-muted)]">{longDate(ex.date)}</div>
        </blockquote>
      )}

      <div className="mt-auto pt-4">
        <span className={`inline-block rounded-md px-2 py-1 text-xs font-medium leading-snug ${TONE[g.tone]}`}>
          {g.tone === "up" ? "↑ " : g.tone === "down" ? "↓ " : ""}
          {g.text}
        </span>
        {row.looked === "partial" && row.unseen.length > 0 && (
          <p className="mt-2 text-xs text-[var(--color-muted)]">Only partly checked.</p>
        )}
        {events.length > 1 && (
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
  const eventsFor = (row: ChannelRow) =>
    report.events
      .filter((e) => roleOf(e) === "action" && channelOf(e) === row.channel)
      .sort((a, b) => a.date.localeCompare(b.date));

  const used = report.playbook.filter((r) => r.theirs + r.world > 0);
  const empty = report.playbook.filter((r) => r.theirs + r.world === 0 && r.looked !== "no");
  const skipped = report.playbook.filter((r) => r.looked === "no" && CHANNELS[r.channel].sources.length > 0);
  const blind = report.playbook.filter((r) => r.looked === "no" && CHANNELS[r.channel].sources.length === 0);

  return (
    <>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {used.map((row) => (
          <Card key={row.channel} row={row} events={eventsFor(row)} />
        ))}
      </ul>

      <dl className="mt-6 space-y-3 text-sm">
        {empty.length > 0 && <Line label="We looked, found nothing">{empty.map((r) => r.label).join(" · ")}</Line>}
        {skipped.length > 0 && (
          <Line label="Didn't check this time">
            {skipped.map((r, i) => (
              <span key={r.channel}>
                {i > 0 && " · "}
                {r.label}
                {r.unseen[0] && (
                  <span className="text-xs text-[var(--color-muted)]"> ({r.unseen[0].why.replace(/^blocked: /, "")})</span>
                )}
              </span>
            ))}
          </Line>
        )}
      </dl>

      {blind.length > 0 && <Blind rows={blind} />}
    </>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="sm:grid sm:grid-cols-[12rem_1fr] sm:gap-x-4">
      <dt className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/**
 * What public data can't show, grouped the way founders think about channels — so "no short videos
 * here" reads as "we can't see short videos", not "they made none".
 */
function Blind({ rows }: { rows: ChannelRow[] }) {
  const byFamily = new Map<Family, ChannelRow[]>();
  for (const r of rows) {
    const f = CHANNELS[r.channel].family;
    byFamily.set(f, [...(byFamily.get(f) ?? []), r]);
  }
  return (
    <div className="mt-6 rounded-xl border border-dashed border-[var(--color-line)] p-5 text-sm">
      <h3 className="font-semibold">Can&rsquo;t be seen from public data</h3>
      <p className="mt-1 text-[var(--color-muted)]">
        These may well have mattered — we just can&rsquo;t check them. Nothing here means they weren&rsquo;t used.
      </p>
      <dl className="mt-4 space-y-2.5">
        {[...byFamily].map(([family, rs]) => (
          <div key={family} className="sm:grid sm:grid-cols-[12rem_1fr] sm:gap-x-4">
            <dt className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              <span className="size-2 rounded-full" style={{ background: FAMILY_COLORS[family] }} />
              {FAMILIES[family]}
            </dt>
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
