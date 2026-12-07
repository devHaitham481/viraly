import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { DEMO } from "@/lib/demo";
import { ReportView } from "@/components/ReportView";
import { TopBar } from "@/components/TopBar";

/**
 * A report at its own address — the product, not a widget on the landing page.
 *
 * For now the only published report is the recorded HabitKit crawl, prerendered at build time with
 * no database, worker or network. Published reports from the library (ARCHITECTURE.md §5) will add
 * their slugs here.
 */
const REPORTS = { habitkit: DEMO } as const;

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(REPORTS).map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const r = REPORTS[slug as keyof typeof REPORTS];
  return r ? { title: `${r.app.name} — growth report · viraly`, description: r.answer.shape } : {};
}

export default async function ReportPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const report = REPORTS[slug as keyof typeof REPORTS];
  if (!report) notFound();

  return (
    <>
      <TopBar />
      <main className="mx-auto max-w-6xl px-4 pb-24 pt-8 sm:px-6 sm:pt-10">
        <ReportView report={report} />
      </main>
    </>
  );
}
