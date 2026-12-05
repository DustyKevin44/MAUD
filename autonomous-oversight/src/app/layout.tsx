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
    default: "Oversight · Keep control of your AI agents",
    template: "%s · Oversight",
  },
  description:
    "Oversight checks every action your AI agents take against your company rules and the law, before it happens. You only step in when it matters.",
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0a0d13",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-page font-sans text-body text-ink">{children}</body>
    </html>
  );
}
