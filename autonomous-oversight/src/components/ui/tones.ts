/**
 * The dashboard's colour language (dark theme). Status colours always ship with an icon or
 * shape + a text label (never colour alone). Full class strings so Tailwind can see them.
 *
 * block    = stopped before it ran (red)
 * escalate = paused for a human (amber)
 * allow    = all clear (green)
 * detect   = found across days (violet)
 */
export type Tone = "block" | "escalate" | "allow" | "detect" | "high" | "info" | "neutral" | "accent";

export const TONE_CHIP: Record<Tone, string> = {
  block: "border-block-line bg-block-bg text-block-ink",
  escalate: "border-flag-line bg-flag-bg text-flag-ink",
  allow: "border-ok-line bg-ok-bg text-ok-ink",
  detect: "border-detect-line bg-detect-bg text-detect-ink",
  high: "border-orange-500/60 bg-orange-500/15 text-orange-100",
  info: "border-accent-line bg-accent-wash text-accent",
  neutral: "border-line-strong bg-panel-3 text-ink-2",
  accent: "border-accent-line bg-accent-wash text-accent",
};

/** Solid fill (bars, dots, rails). */
export const TONE_FILL: Record<Tone, string> = {
  block: "bg-block",
  escalate: "bg-pause",
  allow: "bg-clear",
  detect: "bg-detect",
  high: "bg-orange-500",
  info: "bg-accent",
  neutral: "bg-line-strong",
  accent: "bg-accent",
};

/** Icon colour (icons may wear the status hue; text stays in text inks). */
export const TONE_ICON: Record<Tone, string> = {
  block: "text-red-400",
  escalate: "text-amber-300",
  allow: "text-emerald-400",
  detect: "text-violet-300",
  high: "text-orange-400",
  info: "text-accent",
  neutral: "text-ink-3",
  accent: "text-accent",
};

export const TONE_BORDER: Record<Tone, string> = {
  block: "border-block/80",
  escalate: "border-pause/80",
  allow: "border-clear/80",
  detect: "border-detect/80",
  high: "border-orange-500/80",
  info: "border-accent-line",
  neutral: "border-line",
  accent: "border-accent/70",
};

/** Soft panel wash for banners. */
export const TONE_WASH: Record<Tone, string> = {
  block: "bg-block/10",
  escalate: "bg-pause/10",
  allow: "bg-clear/10",
  detect: "bg-detect/10",
  high: "bg-orange-500/10",
  info: "bg-accent-wash",
  neutral: "bg-panel-2",
  accent: "bg-accent-wash",
};
