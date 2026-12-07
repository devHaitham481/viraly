import type { Metadata } from "next";
import { Newsreader } from "next/font/google";
import "./globals.css";

/**
 * A serif for headings only. The report had one size of grey sans for everything, so section titles
 * read as captions and nothing gave the eye a place to land.
 */
const display = Newsreader({ subsets: ["latin"], variable: "--font-newsreader", display: "swap" });

export const metadata: Metadata = {
  title: "viraly",
  description: "Reconstruct how an app grew, from public sources.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={display.variable}>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
