"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "./cn";

/** Clipboard write with a fallback for non-secure contexts (e.g. http://<lan-ip> on a projector laptop). */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the legacy path
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | null>(null);

  async function onCopy() {
    const ok = await copyText(text);
    setState(ok ? "copied" : "failed");
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), 1800);
  }

  return (
    <button
      type="button"
      onClick={onCopy}
      className={cn(
        "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-[8px] border px-3 text-[13px] font-semibold transition-colors",
        state === "copied"
          ? "border-ok-line bg-ok-bg text-ok-ink"
          : state === "failed"
            ? "border-flag-line bg-flag-bg text-flag-ink"
            : "border-line-strong bg-panel-2 text-ink hover:bg-panel-3",
        className,
      )}
      aria-live="polite"
    >
      {state === "copied" ? <Check aria-hidden className="size-4" /> : <Copy aria-hidden className="size-4" />}
      {state === "copied" ? "Copied" : state === "failed" ? "Select & copy" : label}
    </button>
  );
}

export function CodeBlock({
  code,
  title,
  maxHeightClass = "max-h-[28rem]",
  wrap = true,
  className,
  copyLabel,
}: {
  code: string;
  title?: string;
  maxHeightClass?: string;
  /** Wrap long lines (no horizontal scroll). */
  wrap?: boolean;
  className?: string;
  copyLabel?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-[12px] border border-line bg-page", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-line bg-panel-2 px-3 py-1.5 sm:px-4">
        <span className="min-w-0 truncate font-mono text-[12px] font-semibold text-ink-3">{title ?? "JSON"}</span>
        <CopyButton text={code} label={copyLabel} />
      </div>
      <pre
        tabIndex={0}
        className={cn(
          "overflow-auto p-3 font-mono text-[12.5px] leading-relaxed text-ink sm:p-4",
          wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
          maxHeightClass,
        )}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
