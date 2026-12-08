import type { Report } from "@/lib/report";
import { CHANNELS, FAMILY_COLORS } from "@/lib/channels";
import { displayTitle } from "@/lib/display";
import { buildPlays, type Play, type Stage } from "@/lib/story";
import { clip, longDate } from "@/lib/text";

/**
 * What a reader could copy: one play per channel this product actually worked, strongest evidence
 * first. Each play separates the two things a teardown tends to blur — what *they* did (counted,
 * linked) and what *you* could do (general advice, labelled as such) — and says what growth did
 * after, in timing words only.
 */

const STAGE_TONE: Record<Stage, string> = {
  "Get noticed": "bg-[#2f6fdb]/10 text-[#2f6fdb]",
  "Sign up": "bg-[#17936a]/10 text-[#17936a]",
  "First win": "bg-[#d99a14]/12 text-[#9a6b06]",
  Pay: "bg-[#6b6b76]/10 text-[#46464f]",
  Share: "bg-[#d24d8b]/10 text-[#b03a72]",
};

const TIMING_TONE = {
  up: "text-[var(--color-up)]",
  down: "text-[var(--color-down)]",
  flat: "text-[var(--color-ink)]",
  none: "text-[var(--color-muted)]",
};

const SHOWN = 3;

export function Plays({ report }: { report: Report }) {
  const plays = buildPlays(report);
  if (plays.length === 0) return null;
  const first = plays.slice(0, SHOWN);
  const rest = plays.slice(SHOWN);

  return (
    <div>
      <ol className="grid gap-4 lg:grid-cols-3">
        {first.map((p, i) => (
          <PlayCard key={p.channel} play={p} n={i + 1} />
        ))}
      </ol>
      {rest.length > 0 && (
        <details className="group mt-4">
          <summary className="mx-auto flex w-fit cursor-pointer list-none items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-white px-4 py-2 text-[13px] font-medium shadow-[var(--shadow-card)] hover:bg-[var(--color-paper)]">
            <span className="group-open:hidden">+ {rest.length} more plays</span>
            <span className="hidden group-open:inline">Show fewer</span>
          </summary>
          <ol className="mt-4 grid gap-4 lg:grid-cols-3">
            {rest.map((p, i) => (
              <PlayCard key={p.channel} play={p} n={SHOWN + i + 1} />
            ))}
          </ol>
        </details>
      )}
      <p className="mt-5 text-xs leading-relaxed text-[var(--color-muted)]">
        &ldquo;What they did&rdquo; is from the record. &ldquo;How to try it&rdquo;, effort and what to watch are
        general advice for a small team, not something we measured about {report.app.name}.
      </p>
    </div>
  );
}

function PlayCard({ play, n }: { play: Play; n: number }) {
  const color = FAMILY_COLORS[CHANNELS[play.channel].family];
  return (
    <li className="flex flex-col rounded-2xl border border-[var(--color-line)] bg-white shadow-[var(--shadow-card)]">
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-3">
          <span className="grid size-7 place-items-center rounded-full bg-[var(--color-ink)] font-mono text-[11px] font-semibold text-white">
            {String(n).padStart(2, "0")}
          </span>
          <span className="flex items-center gap-1.5 text-[12px] text-[var(--color-muted)]">
            <span className="size-1.5 rounded-full" style={{ background: color }} />
            {CHANNELS[play.channel].label}
          </span>
        </div>
        <h3 className="mt-4 text-[17px] font-semibold leading-snug tracking-[-0.015em]">{play.title}</h3>
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
          <span className={`rounded-full px-2 py-0.5 font-medium ${STAGE_TONE[play.stage]}`}>{play.stage}</span>
          <span className="text-[var(--color-muted)]">◷ {play.effort}</span>
        </div>

        <div className="mt-4 rounded-xl bg-[var(--color-paper)] p-3.5 text-[13px] leading-snug">
          <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--color-subtle)]">What they did</div>
          <div className="mt-1 font-medium">{play.did}</div>
          {play.example && (
            <a
              href={play.example.url}
              target="_blank"
              rel="noreferrer noopener"
              title={play.example.title}
              className="mt-1.5 block text-[var(--color-muted)] underline decoration-[var(--color-line-strong)] underline-offset-[3px] hover:text-[var(--color-ink)]"
            >
              e.g. {clip(displayTitle(play.example), 72)} · {longDate(play.example.date)}
            </a>
          )}
          <div className={`mt-2 text-[12.5px] font-medium ${TIMING_TONE[play.timing.tone]}`}>{play.timing.text}</div>
        </div>

        <div className="mt-4 text-[13.5px] leading-relaxed">
          <div className="font-mono text-[10.5px] uppercase tracking-wider text-[var(--color-subtle)]">How to try it</div>
          <p className="mt-1 text-[#3f3f46]">{play.how}</p>
        </div>
      </div>
      <div className="border-t border-[var(--color-line)] px-5 py-3 text-[12.5px] text-[var(--color-muted)]">
        <span className="font-medium text-[var(--color-ink)]">→ Watch:</span> {play.metric}
      </div>
    </li>
  );
}
