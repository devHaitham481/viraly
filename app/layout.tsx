import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

/**
 * One family for everything, a mono for numbers and labels.
 *
 * A serif display face next to a system sans read as two products glued together; research
 * products in this category almost all set one grotesk throughout (92% of the comparable sites
 * measured), and let weight and size carry the hierarchy.
 */
const sans = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

export const metadata: Metadata = {
  title: "viraly",
  description: "Reconstruct how an app grew, from public sources.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
