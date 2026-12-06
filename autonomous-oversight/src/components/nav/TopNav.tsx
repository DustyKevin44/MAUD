"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, Moon, Sun, UsersRound, Wrench } from "lucide-react";
import { Sheet } from "@/components/ui/Modal";
import { cn } from "@/components/ui/cn";
import { useOptionalDashboardData } from "@/components/shared/DashboardDataProvider";
import { useTheme } from "@/components/shared/theme";
import { VIEW_HOME, modeForPath, useViewMode, type ViewMode } from "@/components/shared/view-mode";

type NavItem = { href: string; label: string; muted: boolean };

/** Team view: the simple overview, the demo and the road view. Tech view: the full dashboard and the deep dive. */
const NAV: Record<ViewMode, NavItem[]> = {
  team: [
    { href: "/overview", label: "Overview", muted: false },
    { href: "/demo", label: "Demo", muted: false },
    { href: "/road", label: "Road view", muted: false },
  ],
  tech: [
    { href: "/dashboard", label: "Dashboard", muted: false },
    { href: "/demo", label: "Demo", muted: false },
    { href: "/technical", label: "How it works", muted: true },
  ],
};

/** The current layer: the page's own layer when it has one, else the remembered choice. */
function useCurrentMode(): [ViewMode, (next: ViewMode) => void] {
  const pathname = usePathname();
  const [stored, setStored] = useViewMode();
  const fromPath = modeForPath(pathname);
  // Opening a layer's page makes it the remembered layer (so Home and the demo link back to it).
  useEffect(() => {
    if (fromPath) setStored(fromPath);
  }, [fromPath, setStored]);
  return [fromPath ?? stored, setStored];
}

/** Team / Tech switch. One account for now; switching on a layer's page opens the other layer (keeping an open item). */
function ViewSwitch({ className, onSwitched }: { className?: string; onSwitched?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mode, setMode] = useCurrentMode();

  function choose(next: ViewMode) {
    onSwitched?.();
    if (next === mode) return;
    setMode(next);
    const here = modeForPath(pathname);
    if (here && here !== next) {
      const sp = new URLSearchParams(window.location.search);
      const keep = new URLSearchParams();
      const alert = sp.get("alert");
      const team = sp.get("team");
      if (alert) keep.set("alert", alert);
      if (team) keep.set("team", team);
      const q = keep.toString();
      router.push(q ? `${VIEW_HOME[next]}?${q}` : VIEW_HOME[next]);
    }
  }

  const options: Array<{ id: ViewMode; label: string; icon: typeof UsersRound; title: string }> = [
    { id: "team", label: "Team", icon: UsersRound, title: "Simple overview for HR, marketing and other teams" },
    { id: "tech", label: "Tech", icon: Wrench, title: "The full dashboard with every detail" },
  ];
  return (
    <div role="group" aria-label="View" className={cn("rounded-[10px] border border-line-strong bg-panel p-0.5", className ?? "inline-flex")}>
      {options.map((o) => {
        const Icon = o.icon;
        const active = mode === o.id;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={active}
            title={o.title}
            onClick={() => choose(o.id)}
            className={cn(
              "inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[13px] font-semibold transition-colors",
              active ? "bg-accent-strong text-white" : "text-ink-3 hover:text-ink",
            )}
          >
            <Icon aria-hidden className="size-3.5" />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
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

function ThemeToggle({ className }: { className?: string }) {
  const [theme, , toggle] = useTheme();
  const isLight = theme === "light";

  return (
    <button
      type="button"
      role="switch"
      aria-checked={isLight}
      aria-label={isLight ? "Switch to dark mode" : "Switch to light mode"}
      title={isLight ? "Switch to dark mode" : "Switch to light mode"}
      onClick={toggle}
      className={cn(
        "inline-flex h-11 shrink-0 items-center gap-0.5 rounded-[10px] border border-line-strong bg-panel p-0.5 transition-colors hover:border-accent/60",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "grid size-9 place-items-center rounded-[8px] transition-all",
          !isLight ? "bg-panel-3 text-accent ring-1 ring-accent-line" : "text-ink-3",
        )}
      >
        <Moon className="size-4" />
      </span>
      <span
        aria-hidden
        className={cn(
          "grid size-9 place-items-center rounded-[8px] transition-all",
          isLight ? "bg-amber-100 text-amber-700 ring-1 ring-amber-300/80" : "text-ink-3",
        )}
      >
        <Sun className="size-4" />
      </span>
    </button>
  );
}

export function TopNav() {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mode] = useCurrentMode();
  const nav = NAV[mode];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page/95 backdrop-blur supports-[backdrop-filter]:bg-page/85">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-3 focus:z-40 focus:rounded-[8px] focus:bg-panel focus:px-3 focus:py-2.5 focus:font-semibold focus:text-ink focus:shadow-md"
      >
        Skip to content
      </a>
      <div className="mx-auto flex h-[72px] w-full max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="MAUD — Home"
          className="-ml-1 flex min-h-11 shrink-0 items-center rounded-[8px] px-2 font-brand text-[28px] font-extrabold uppercase leading-none tracking-[0.22em] text-ink transition-colors hover:text-accent sm:text-[32px] sm:tracking-[0.26em]"
        >
          MAUD
        </Link>

        <CompanyChip className="hidden truncate border-l border-line pl-4 lg:block" />

        <nav aria-label="Main" className="ml-auto hidden items-center gap-1 md:flex">
          {nav.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-11 items-center rounded-[8px] px-3 text-[14px] font-semibold transition-colors",
                  active
                    ? "text-ink after:absolute after:inset-x-3 after:-bottom-[15px] after:h-0.5 after:rounded-full after:bg-accent"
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
        <ViewSwitch className="hidden md:inline-flex" />

        <div className="ml-auto flex items-center gap-2 md:ml-0">
          <ThemeToggle className="min-[1660px]:absolute min-[1660px]:right-5 min-[1660px]:top-1/2 min-[1660px]:-translate-y-1/2" />
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            className="inline-flex min-h-11 items-center gap-2 rounded-[8px] border border-line-strong bg-panel px-3 text-[14px] font-semibold text-ink md:hidden"
          >
            <Menu aria-hidden className="size-4" />
            Menu
          </button>
        </div>
      </div>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title="Menu" side="left" closeLabel="Close menu">
        <nav aria-label="Main" className="-mx-2 flex flex-col gap-1">
          {nav.map((item) => {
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
        <div className="mt-6 border-t border-line pt-4">
          <p className="mb-2 text-eyebrow uppercase text-ink-3">View</p>
          <ViewSwitch className="flex w-full" onSwitched={() => setMenuOpen(false)} />
          <p className="mt-2 text-[13px] text-ink-3">Team: the simple overview. Tech: the full dashboard.</p>
        </div>
        <CompanyChip className="mt-6 border-t border-line pt-4" />
      </Sheet>
    </header>
  );
}
