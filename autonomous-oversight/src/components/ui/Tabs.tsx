"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "./cn";

export interface TabItem<Id extends string> {
  id: Id;
  label: string;
  icon?: LucideIcon;
  hint?: string;
  /** Shown as a small number after the label (e.g. items in that view). */
  count?: number;
}

/** Controlled, keyboard-navigable tab list (ArrowLeft/ArrowRight/Home/End). Underline style. */
export function Tabs<Id extends string>({
  items,
  value,
  onChange,
  idPrefix,
  ariaLabel = "Sections",
  className,
  fill = false,
}: {
  items: TabItem<Id>[];
  value: Id;
  onChange: (id: Id) => void;
  idPrefix: string;
  ariaLabel?: string;
  className?: string;
  /** Equal-width tabs that always fit (label over count on small screens). */
  fill?: boolean;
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
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        "border-b border-line",
        fill ? "grid auto-cols-fr grid-flow-col" : "flex gap-1 overflow-x-auto [scrollbar-width:thin]",
        className,
      )}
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
              "-mb-px flex min-h-11 shrink-0 items-center border-b-2 text-[14px] font-semibold transition-colors",
              fill ? "min-w-0 flex-col justify-center gap-0.5 px-1 py-1.5 sm:flex-row sm:gap-2 sm:px-3" : "gap-2 px-3",
              active ? "border-accent text-ink" : "border-transparent text-ink-3 hover:text-ink",
            )}
          >
            {Icon ? <Icon aria-hidden className="size-4" /> : null}
            <span>{t.label}</span>
            {typeof t.count === "number" ? (
              <span
                className={cn(
                  "rounded-full px-1.5 text-[12px] tabular-nums",
                  active ? "bg-accent-wash text-accent" : "bg-panel-3 text-ink-3",
                )}
              >
                {t.count.toLocaleString("en-US")}
              </span>
            ) : null}
            {t.hint ? <span className="hidden text-[12px] font-medium text-ink-3 xl:inline">{t.hint}</span> : null}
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
  // Panels stay mounted (hidden) so in-progress runs and edits survive tab switches.
  return (
    <div role="tabpanel" id={`${idPrefix}-panel-${id}`} aria-labelledby={`${idPrefix}-tab-${id}`} hidden={!active} className="animate-fade">
      {children}
    </div>
  );
}
