"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

/** Right-hand slide-over. Esc / backdrop click closes it. */
export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    closeRef.current?.focus();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label="Raw event hydration">
      <button
        type="button"
        aria-label="Close drawer"
        onClick={onClose}
        className="absolute inset-0 animate-fade cursor-default bg-black/65 backdrop-blur-[2px]"
      />
      <div className="relative flex h-full w-full max-w-[52rem] animate-drawer flex-col border-l border-line-strong bg-page shadow-2xl shadow-black">
        <div className="flex items-start justify-between gap-4 border-b border-line bg-panel px-6 py-5">
          <div className="min-w-0">
            <div className="text-2xl font-semibold tracking-tight text-ink">{title}</div>
            {subtitle ? <div className="mt-1 text-base text-ink-2">{subtitle}</div> : null}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-2 rounded-xl border border-line-strong bg-panel-2 px-3 py-2 text-base font-semibold text-ink hover:bg-panel-3"
          >
            <X aria-hidden className="size-5" /> Close
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}
