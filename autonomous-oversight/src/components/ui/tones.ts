/**
 * The dashboard's colour language (light theme). Status colours always ship with an icon or
 * shape + a text label (never colour alone). Full class strings so Tailwind can see them.
 *
 * block    = stopped before it ran (dark, like the "Blocked" pill)
 * escalate = paused / flagged for a human (amber)
 * allow    = all clear (green)
 * detect   = found across days (neutral ink; the hollow ring marker carries the meaning)
 */
export type Tone = "block" | "escalate" | "allow" | "detect" | "high" | "info" | "neutral" | "accent";

export const TONE_CHIP: Record<Tone, string> = {
  block: "border-stop bg-stop text-white",
  escalate: "border-flag-line bg-flag-bg text-flag-ink",
  allow: "border-ok-line bg-ok-bg text-ok-ink",
  detect: "border-line-strong bg-panel text-ink-2",
  high: "border-flag-line bg-flag-bg text-flag-ink",
  info: "border-accent-line bg-accent-wash text-accent",
  neutral: "border-line bg-low-bg text-low-ink",
  accent: "border-accent-line bg-accent-wash text-accent",
};

/** Solid fill (bars, dots, rails). */
export const TONE_FILL: Record<Tone, string> = {
  block: "bg-status-block",
  escalate: "bg-status-escalate",
  allow: "bg-status-allow",
  detect: "bg-status-detect",
  high: "bg-status-escalate",
  info: "bg-accent",
  neutral: "bg-line-strong",
  accent: "bg-accent",
};

/** Icon colour (icons may wear the status hue; text stays in text inks). */
export const TONE_ICON: Record<Tone, string> = {
  block: "text-ink",
  escalate: "text-flag-ink",
  allow: "text-ok-ink",
  detect: "text-ink-2",
  high: "text-flag-ink",
  info: "text-accent",
  neutral: "text-ink-3",
  accent: "text-accent",
};

export const TONE_BORDER: Record<Tone, string> = {
  block: "border-stop",
  escalate: "border-flag-line",
  allow: "border-ok-line",
  detect: "border-line-strong",
  high: "border-flag-line",
  info: "border-accent-line",
  neutral: "border-line",
  accent: "border-accent-line",
};

/** Soft panel wash for banners. */
export const TONE_WASH: Record<Tone, string> = {
  block: "bg-panel",
  escalate: "bg-flag-bg/60",
  allow: "bg-ok-bg/60",
  detect: "bg-panel",
  high: "bg-flag-bg/60",
  info: "bg-accent-wash",
  neutral: "bg-panel-2",
  accent: "bg-accent-wash",
};
