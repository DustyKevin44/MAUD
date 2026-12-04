"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  icon?: LucideIcon;
  hint?: string;
}

/** Controlled, keyboard-navigable tab list (ArrowLeft/ArrowRight/Home/End). */
export function Tabs<Id extends string>({
  items,
  value,
  onChange,
  idPrefix,
}: {
  items: TabItem<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  idPrefix: string;
}) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const idx = items.findIndex((t) => t.id === value);
    let next = -1;
    if (e.key === "ArrowRight") next = (idx + 1) % items.length;
    else if (e.key === "ArrowLeft") next = (idx - 1 + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    if (next >= 0) {
      e.preventDefault();
      onChange(items[next].id);
      refs.current[next]?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label="Dashboard sections"
      onKeyDown={onKeyDown}
      className="flex gap-2 overflow-x-auto rounded-2xl border border-line bg-panel p-1.5"
    >
      {items.map((t, i) => {
        const active = t.id === value;
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${idPrefix}-tab-${t.id}`}
            aria-selected={active}
            aria-controls={`${idPrefix}-panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cn(
              "flex min-w-max flex-1 items-center justify-center gap-2.5 rounded-xl px-4 py-3 text-lg font-semibold transition-colors",
              active ? "bg-series-1 text-white shadow-lg shadow-sky-950/50" : "text-ink-2 hover:bg-white/5 hover:text-ink",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "grid size-7 place-items-center rounded-lg text-[15px] font-bold",
                active ? "bg-white/20" : "bg-panel-3 text-ink-2",
              )}
            >
              {i + 1}
            </span>
            {Icon ? <Icon aria-hidden className="size-5" /> : null}
            <span>{t.label}</span>
            {t.hint ? (
              <span className={cn("hidden text-[15px] font-medium 2xl:inline", active ? "text-white/85" : "text-ink-3")}>
                {t.hint}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel<Id extends string>({
  id,
  active,
  idPrefix,
  children,
}: {
  id: Id;
  active: boolean;
  idPrefix: string;
  children: ReactNode;
}) {
  // Panels stay mounted (hidden) so in-progress gate runs and wizard edits survive tab switches.
  return (
    <div
      role="tabpanel"
      id={`${idPrefix}-panel-${id}`}
      aria-labelledby={`${idPrefix}-tab-${id}`}
      hidden={!active}
      className="animate-fade"
    >
      {children}
    </div>
  );
}
