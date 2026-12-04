/**
 * The dashboard's colour language. Status colours always ship with an icon + label
 * (never colour alone). Full class strings so Tailwind can see them.
 */
export type Tone = "block" | "escalate" | "allow" | "detect" | "high" | "info" | "neutral" | "accent";

export const TONE_CHIP: Record<Tone, string> = {
  block: "border-red-500/70 bg-red-500/15 text-red-100",
  escalate: "border-amber-400/70 bg-amber-400/15 text-amber-100",
  allow: "border-emerald-500/70 bg-emerald-500/15 text-emerald-100",
  detect: "border-violet-400/70 bg-violet-500/20 text-violet-100",
  high: "border-orange-500/70 bg-orange-500/15 text-orange-100",
  info: "border-sky-400/60 bg-sky-500/15 text-sky-100",
  neutral: "border-line-strong bg-white/5 text-ink-2",
  accent: "border-series-1/70 bg-series-1/15 text-sky-100",
};

/** Solid fill (bars, dots, rails). */
export const TONE_FILL: Record<Tone, string> = {
  block: "bg-status-block",
  escalate: "bg-status-escalate",
  allow: "bg-status-allow",
  detect: "bg-status-detect",
  high: "bg-orange-500",
  info: "bg-sky-400",
  neutral: "bg-line-strong",
  accent: "bg-series-1",
};

/** Icon colour (icons may wear the status hue; text stays in text inks). */
export const TONE_ICON: Record<Tone, string> = {
  block: "text-red-400",
  escalate: "text-amber-300",
  allow: "text-emerald-400",
  detect: "text-violet-300",
  high: "text-orange-400",
  info: "text-sky-300",
  neutral: "text-ink-3",
  accent: "text-sky-300",
};

export const TONE_BORDER: Record<Tone, string> = {
  block: "border-red-500/80",
  escalate: "border-amber-400/80",
  allow: "border-emerald-500/80",
  detect: "border-violet-400/80",
  high: "border-orange-500/80",
  info: "border-sky-400/70",
  neutral: "border-line",
  accent: "border-series-1/80",
};

/** Soft panel wash for big banners. */
export const TONE_WASH: Record<Tone, string> = {
  block: "bg-red-500/12",
  escalate: "bg-amber-400/12",
  allow: "bg-emerald-500/12",
  detect: "bg-violet-500/12",
  high: "bg-orange-500/12",
  info: "bg-sky-500/10",
  neutral: "bg-panel-2",
  accent: "bg-series-1/10",
};
