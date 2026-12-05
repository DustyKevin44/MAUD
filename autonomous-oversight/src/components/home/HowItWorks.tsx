import { BookOpen, Bot, Cctv, Hand, Landmark, Mail, Megaphone, CalendarClock, Plug, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/cn";

/** "Fits right in": the workflow before and after MAUD is the same line, with one quiet check in the middle. */

const POINTS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  { icon: Plug, title: "Connect in one setting", body: "Your agents connect with one setting. Their code, prompts and tools stay exactly the same." },
  { icon: Zap, title: "Silent on good days", body: "Everyday actions go straight through. Nobody waits, nobody clicks, nobody reads a log." },
  {
    icon: Hand,
    title: "One clear question when it matters",
    body: "Clear rule breaks are stopped and the agent is told why, so it fixes itself. Grey areas become one yes-or-no question for a person.",
  },
  { icon: BookOpen, title: "Each customer, their own rules", body: "Each customer adds their own handbook. Swedish law, GDPR and the EU AI Act are built in." },
];

const DESTINATIONS: Array<{ icon: LucideIcon; label: string }> = [
  { icon: Landmark, label: "Bank" },
  { icon: Mail, label: "Email" },
  { icon: CalendarClock, label: "Schedule" },
  { icon: Megaphone, label: "Social" },
];

function Node({ icon: Icon, label, compact, className }: { icon: LucideIcon; label: string; compact?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2 rounded-[10px] border px-2.5 py-2 text-[14px] font-semibold sm:px-3", className)}>
      <Icon aria-hidden className="size-4" />
      {/* On phones the agent node is icon-only so the whole line fits. */}
      <span className={compact ? "sr-only sm:not-sr-only" : undefined}>{label}</span>
    </span>
  );
}

function Destinations() {
  return (
    <span className="flex shrink-0 items-center gap-0.5 rounded-[10px] border border-line bg-panel-2 p-1 sm:gap-1">
      {DESTINATIONS.map((d) => {
        const Icon = d.icon;
        return (
          <span key={d.label} title={d.label} className="grid size-6 place-items-center rounded-[7px] text-ink-2 sm:size-8">
            <Icon aria-hidden className="size-4" />
            <span className="sr-only">{d.label}</span>
          </span>
        );
      })}
    </span>
  );
}

function Wire() {
  return <span aria-hidden className="h-px min-w-3 flex-1 bg-line-strong sm:min-w-6" />;
}

export function HowItWorks() {
  return (
    <section aria-labelledby="how-title">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-eyebrow uppercase text-accent">Fits right in</p>
        <h2 id="how-title" className="text-balance mt-2 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[40px]">
          Nobody works differently. They just stop worrying.
        </h2>
        <p className="mt-3 text-[17px] text-ink-2">
          MAUD sits quietly between the agent and the real world. No new steps for the agent, no new tool for the people. It only
          speaks up when something is wrong.
        </p>
      </div>

      <figure aria-label="The agent's workflow before and with MAUD" className="mx-auto mt-8 max-w-4xl rounded-[20px] border border-line bg-panel p-4 sm:p-6">
        <div className="grid gap-4">
          <div className="grid gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:items-center sm:gap-4">
            <span className="text-eyebrow uppercase text-ink-3">Today</span>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:gap-3">
              <Node icon={Bot} label="AI agent" compact className="border-line-strong bg-panel-2 text-ink" />
              <Wire />
              <span className="shrink-0 text-[12px] font-medium text-ink-4">nobody checks</span>
              <Wire />
              <Destinations />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-[6.5rem_minmax(0,1fr)] sm:items-center sm:gap-4">
            <span className="text-eyebrow uppercase text-accent">With MAUD</span>
            <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:gap-3">
              <Node icon={Bot} label="AI agent" compact className="border-line-strong bg-panel-2 text-ink" />
              <Wire />
              <Node icon={Cctv} label="MAUD" className="border-accent-line bg-accent-wash font-brand uppercase tracking-[0.12em] text-accent" />
              <Wire />
              <Destinations />
            </div>
          </div>
        </div>
        <figcaption className="mt-4 border-t border-line pt-4 text-center text-[14px] text-ink-3">
          Same agent, same tools, same people. One quiet check in between.
        </figcaption>
      </figure>

      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {POINTS.map((s) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className="rounded-[18px] border border-line bg-panel p-5">
              <span className="grid size-10 place-items-center rounded-[11px] border border-accent-line bg-accent-wash text-accent">
                <Icon aria-hidden className="size-5" />
              </span>
              <h3 className="mt-4 text-[17px] font-semibold text-ink">{s.title}</h3>
              <p className="mt-1.5 text-[15px] text-ink-2">{s.body}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
