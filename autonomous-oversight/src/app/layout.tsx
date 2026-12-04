import type { Metadata, Viewport } from "next";
import "./globals.css";

// System font stack on purpose: no network font fetch, so the stage demo works offline.
export const metadata: Metadata = {
  title: "Two-Speed AI Oversight Gateway · Andon Café Stockholm",
  description:
    "Human-in-Command oversight for autonomous AI agents: a pre-execution gate with three parallel auditors, plus a 30-day slow-path review.",
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0a0d13",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-page font-sans text-base text-ink">{children}</body>
    </html>
  );
}
