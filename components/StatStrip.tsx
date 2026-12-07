import type { Report } from "@/lib/report";
import { cadence, growthChange } from "@/lib/words";
import { duration, fmtInt, monthYear } from "@/lib/text";

/**
 * The numbers a founder asks first, as one metric row: a single surface divided into cells, the
 * way analytics products show headline figures. Each cell says what it measures underneath, so a
 * number never stands without its unit or its window.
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
    out.push({ label: "App Store ratings", value: fmtInt(latest.value as number), note: `as of ${monthYear(latest.date)}` });
  }
  if (i.growth_multiple !== null && i.growth_windows) {
    const late = r.answer.unseen.includes("first snapshot");
    out.push({
      label: "Growth",
      value: i.growth_multiple >= 1.6 ? `${i.growth_multiple.toFixed(i.growth_multiple >= 10 ? 0 : 1)}×` : growthChange(i.growth_multiple),
      note: late ? "recent vs our first snapshots" : "new ratings a month, recent vs early",
    });
  }
  if (i.quality) {
    const q = i.quality;
    out.push({
      label: "Star rating",
      value: `${q.last.value}`,
      note: q.verdict === "held" ? "steady as it grew" : q.verdict === "improved" ? `up from ${q.first.value}` : `down from ${q.first.value}`,
    });
  }
  if (i.feature_releases > 0 && i.median_days_between_releases) {
    const pace = cadence(i.median_days_between_releases).replace(/^roughly /, "");
    out.push({
      label: pace.startsWith("every ") ? "Ships every" : "Ships",
      value: pace.replace(/^every /, ""),
      note: `${fmtInt(i.feature_releases)} feature updates seen`,
    });
  }
  return out;
}

export function StatStrip({ report }: { report: Report }) {
  const s = stats(report);
  if (s.length === 0) return null;
  return (
    // One-pixel gaps over the line colour draw the dividers at every width; the last cell spans the
    // row when the count is odd, so no empty grey cell shows on two columns.
    <dl
      className={`grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--color-line)] bg-[var(--color-line)] shadow-[var(--shadow-card)] ${
        s.length === 5 ? "lg:grid-cols-5" : s.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"
      }`}
    >
      {s.map((x, k) => (
        <div
          key={x.label}
          className={`bg-white p-4 sm:p-5 ${s.length % 2 === 1 && k === s.length - 1 ? "col-span-2 lg:col-span-1" : ""}`}
        >
          <dt className="text-[12px] font-medium text-[var(--color-muted)]">{x.label}</dt>
          <dd className="tabular mt-1.5 whitespace-nowrap text-[21px] font-semibold leading-none tracking-[-0.02em] sm:text-[23px]">
            {x.label === "Star rating" && <span className="mr-1 text-[0.8em] text-[#f5a623]">★</span>}
            {x.value}
          </dd>
          <dd className="mt-2 text-xs leading-snug text-[var(--color-muted)]">{x.note}</dd>
        </div>
      ))}
    </dl>
  );
}
