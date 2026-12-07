import type { Report } from "@/lib/report";
import { cadence, growthChange } from "@/lib/words";
import { duration, fmtInt, monthYear } from "@/lib/text";

/**
 * The five numbers a founder asks first, before any prose.
 *
 * They were all computed already and sat in a small panel at the bottom of the page. Each card says
 * what it measures underneath, so a number never stands without its unit or its window.
 */

interface Stat {
  label: string;
  value: string;
  note: string;
}

function stats(r: Report): Stat[] {
  const i = r.insights;
  const ratings = r.metrics.filter((m) => m.metric === "ios_rating_count" && typeof m.value === "number");
  const latest = ratings.at(-1);
  const out: Stat[] = [];

  out.push(
    i.pre_launch_days !== null
      ? { label: "Before launch", value: duration(i.pre_launch_days), note: "public before the app came out" }
      : { label: "Launched", value: i.launch_date ? monthYear(i.launch_date) : "—", note: "on the App Store" },
  );

  if (latest) {
    out.push({
      label: "App Store ratings",
      value: fmtInt(latest.value as number),
      note: `as of ${monthYear(latest.date)}`,
    });
  }

  if (i.growth_multiple !== null && i.growth_windows) {
    const late = r.answer.unseen.includes("first snapshot");
    out.push({
      label: "Growth",
      value: i.growth_multiple >= 1.6 ? `${i.growth_multiple.toFixed(i.growth_multiple >= 10 ? 0 : 1)}×` : growthChange(i.growth_multiple),
      note: `${late ? "recent vs our first snapshots" : "new ratings a month, recent vs early"}`,
    });
  }

  if (i.quality) {
    const q = i.quality;
    out.push({
      label: "Star rating",
      value: `★ ${q.last.value}`,
      note: q.verdict === "held" ? "steady as it grew" : q.verdict === "improved" ? `up from ${q.first.value}` : `down from ${q.first.value}`,
    });
  }

  if (i.feature_releases > 0 && i.median_days_between_releases) {
    out.push({
      label: "Ships",
      value: cadence(i.median_days_between_releases).replace(/^roughly /, ""),
      note: `${fmtInt(i.feature_releases)} feature updates seen`,
    });
  }
  return out;
}

export function StatStrip({ report }: { report: Report }) {
  const s = stats(report);
  if (s.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {s.map((x) => (
        <div key={x.label} className="rounded-xl border border-[var(--color-line)] border-t-[3px] border-t-[var(--color-accent)] bg-white p-4">
          <dt className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">{x.label}</dt>
          <dd className="mt-1.5 font-[family-name:var(--font-display)] text-[1.7rem] leading-none tracking-tight">
            {x.value}
          </dd>
          <dd className="mt-1.5 text-xs leading-snug text-[var(--color-muted)]">{x.note}</dd>
        </div>
      ))}
    </dl>
  );
}
