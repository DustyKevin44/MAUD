"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { Sheet } from "@/components/ui/Modal";
import { cn } from "@/components/ui/cn";
import { useOptionalDashboardData } from "@/components/shared/DashboardDataProvider";

const NAV = [
  { href: "/dashboard", label: "Dashboard", muted: false },
  { href: "/demo", label: "Demo", muted: false },
  { href: "/technical", label: "How it works", muted: true },
] as const;

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-7 shrink-0", className)}>
      <defs>
        <linearGradient id="ovs-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#6ea8fe" />
          <stop offset="1" stopColor="#2f6fdb" />
        </linearGradient>
      </defs>
      <rect width="24" height="24" rx="7" fill="url(#ovs-logo)" />
      <circle cx="12" cy="12" r="5.5" fill="none" stroke="#0a0d13" strokeWidth="2.25" />
      <circle cx="12" cy="12" r="1.9" fill="#0a0d13" />
    </svg>
  );
}

/**
 * The example company's name. Only on /demo: everywhere else the product speaks to "your company",
 * and the example company stays inside the demo.
 */
function CompanyChip({ className }: { className?: string }) {
  const pathname = usePathname();
  const ctx = useOptionalDashboardData();
  const meta = ctx?.state.data?.workspace.meta;
  if (!meta || !isActive(pathname, "/demo")) return null;
  return (
    <p className={cn("min-w-0 text-[13px] text-ink-3", className)}>
      <span>Example company: </span>
      <span className="font-semibold text-ink-2">{meta.companyName}</span>
    </p>
  );
}

export function TopNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page/95 backdrop-blur supports-[backdrop-filter]:bg-page/85">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-40 focus:rounded-[8px] focus:bg-panel focus:px-3 focus:py-2.5 focus:font-semibold focus:text-ink focus:shadow-md"
      >
        Skip to content
      </a>
      <div className="mx-auto flex h-16 w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="-ml-1 flex min-h-11 shrink-0 items-center gap-2 rounded-[8px] px-1 text-[16px] font-bold text-ink">
          <LogoMark />
          Oversight
        </Link>

        <CompanyChip className="hidden truncate border-l border-line pl-3 lg:block" />

        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 md:flex">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-11 items-center rounded-[8px] px-3 text-[14px] font-semibold transition-colors",
                  active
                    ? "text-ink after:absolute after:inset-x-3 after:-bottom-[11px] after:h-0.5 after:rounded-full after:bg-accent"
                    : item.muted
                      ? "text-ink-3 hover:bg-panel-3 hover:text-ink"
                      : "text-ink-2 hover:bg-panel-3 hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-line-strong bg-panel px-3 text-[14px] font-semibold text-ink md:hidden"
        >
          <Menu aria-hidden className="size-4" />
          Menu
        </button>
      </div>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu" side="left" closeLabel="Close menu">
        <nav aria-label="Main" className="-mx-2 flex flex-col gap-1">
          {NAV.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={cn(
                  "flex min-h-12 items-center rounded-[8px] border-l-2 px-3 text-[15px] font-semibold",
                  active
                    ? "border-accent bg-accent-wash text-ink"
                    : item.muted
                      ? "border-transparent text-ink-3 hover:bg-panel-3 hover:text-ink"
                      : "border-transparent text-ink-2 hover:bg-panel-3 hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <CompanyChip className="mt-6 border-t border-line pt-4" />
      </Sheet>
    </header>
  );
}
