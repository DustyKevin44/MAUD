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
        "inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[15px] font-semibold transition-colors",
        state === "copied"
          ? "border-emerald-500/70 bg-emerald-500/15 text-emerald-100"
          : state === "failed"
            ? "border-amber-400/70 bg-amber-400/15 text-amber-100"
            : "border-line-strong bg-panel-3 text-ink hover:bg-panel-2",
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
  /** Wrap long lines (no horizontal scroll on the projector). */
  wrap?: boolean;
  className?: string;
  copyLabel?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-line-strong bg-[#0b0f17]", className)}>
      <div className="flex items-center justify-between gap-3 border-b border-line bg-panel-2 px-4 py-2">
        <span className="truncate font-mono text-[15px] font-semibold text-ink-2">{title ?? "JSON"}</span>
        <CopyButton text={code} label={copyLabel} />
      </div>
      <pre
        className={cn(
          "overflow-auto p-4 font-mono text-[15px] leading-relaxed text-sky-50",
          wrap ? "whitespace-pre-wrap break-words" : "whitespace-pre",
          maxHeightClass,
        )}
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
