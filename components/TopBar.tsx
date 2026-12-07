import Link from "next/link";

/** The product's top bar: wordmark home, the example report, compare, and a way to start one. */
export function TopBar() {
  return (
    <header className="border-b border-[var(--color-line)] bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em]">
          <span className="grid size-6 place-items-center rounded-md bg-[var(--color-ink)] text-[12px] text-white">v</span>
          viraly
        </Link>
        <nav className="flex items-center gap-1 text-[13px] font-medium">
          <Link href="/r/habitkit" className="rounded-md px-3 py-1.5 text-[var(--color-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]">
            Example
          </Link>
          <Link href="/compare" className="rounded-md px-3 py-1.5 text-[var(--color-muted)] hover:bg-[var(--color-paper)] hover:text-[var(--color-ink)]">
            Compare
          </Link>
          <Link href="/#top" className="ml-1 rounded-md bg-[var(--color-ink)] px-3 py-1.5 text-white hover:bg-black">
            New report
          </Link>
        </nav>
      </div>
    </header>
  );
}
