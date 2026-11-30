import type { Metadata, Viewport } from "next";
import { Caveat, Quicksand } from "next/font/google";
import "./globals.css";

// Self-hosted by next/font at build time: no requests to Google at runtime.
const quicksand = Quicksand({ variable: "--font-quicksand", subsets: ["latin"], weight: ["400", "500", "600", "700"] });
const caveat = Caveat({ variable: "--font-caveat", subsets: ["latin"], weight: ["600", "700"] });

export const metadata: Metadata = {
  title: "RBS Secret Santa 2026",
  description: "Private Secret Santa for the RBS team",
};

export const viewport: Viewport = {
  themeColor: "#12241b",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${quicksand.variable} ${caveat.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
