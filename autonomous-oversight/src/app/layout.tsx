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
    default: "MAUD · The speed camera for AI agents",
    template: "%s · MAUD",
  },
  description:
    "MAUD checks every action an AI agent takes against the company's rules and the law, before it happens. Good work goes straight through; mistakes get stopped in time.",
};

export const viewport: Viewport = {
  colorScheme: "dark light",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0a0d13" },
    { media: "(prefers-color-scheme: light)", color: "#e5eaf3" },
  ],
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("oversight.theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} h-full antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-page font-sans text-body text-ink">{children}</body>
    </html>
  );
}
