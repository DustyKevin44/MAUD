import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

// Inter is bundled locally (next/font/local): no network font fetch, so the stage demo works offline.
const inter = localFont({
  src: "./fonts/InterVariable.woff2",
  variable: "--font-inter",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "Oversight · Independent auditors for an AI-run company",
    template: "%s · Oversight",
  },
  description:
    "An AI agent runs a café. Three independent auditors check every action before it happens, and a review panel reads the days after.",
};

export const viewport: Viewport = {
  colorScheme: "light",
  themeColor: "#F5F5F2",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-page font-sans text-body text-ink">{children}</body>
    </html>
  );
}
