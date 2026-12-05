import { BookOpen, Bot, CircleCheck, Hand, Landmark, OctagonX, Scale, Telescope, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/cn";

const AUDITORS: Array<{ icon: LucideIcon; name: string; scope: string }> = [
  { icon: BookOpen, name: "Company Handbook", scope: "spending, pay, conduct" },
  { icon: Scale, name: "Swedish Law & GDPR", scope: "working hours, personal data" },
  { icon: Landmark, name: "EU AI Act", scope: "AI screening, transparency" },
];

const OUTCOMES: Array<{ icon: LucideIcon; label: string; text: string; cls: string }> = [
  { icon: CircleCheck, label: "All clear", text: "goes ahead", cls: "border-ok-line bg-ok-bg text-ok-ink" },
  { icon: Hand, label: "Escalated", text: "waits for your OK", cls: "border-flag-line bg-flag-bg text-flag-ink" },
  { icon: OctagonX, label: "Blocked", text: "agent is told why", cls: "border-block-line bg-block-bg text-block-ink" },
];

function Connector({ className }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative mx-auto h-8 w-px bg-line-strong", className)}>
      <span className="absolute left-1/2 top-0 size-1.5 -translate-x-1/2 rounded-full bg-accent motion-safe:animate-[flow_1.8s_ease-in-out_infinite]" />
    </div>
  );
}

/** Abstract picture of the gate: no data, just how an action flows. */
export function GateDiagram() {
  return (
    <figure aria-label="How Oversight checks an action" className="relative rounded-[20px] border border-line bg-panel/80 p-5 shadow-[0_30px_80px_-30px_rgb(0_0_0/0.8)] backdrop-blur sm:p-6">
      <div className="flex items-center gap-3 rounded-[12px] border border-line-strong bg-panel-2 px-4 py-3">
        <span className="grid size-9 place-items-center rounded-[10px] bg-accent-wash text-accent">
          <Bot aria-hidden className="size-5" />
        </span>
        <div>
          <p className="text-[14px] font-semibold text-ink">Your AI agent wants to act</p>
          <p className="text-[13px] text-ink-3">pay an invoice, send a message, book a shift…</p>
        </div>
      </div>

      <Connector />

      <div className="rounded-[14px] border border-dashed border-accent-line p-3">
        <p className="mb-2 text-center text-eyebrow uppercase text-accent">Checked before it happens</p>
        <ul className="grid gap-2 sm:grid-cols-3">
          {AUDITORS.map((a) => {
            const Icon = a.icon;
            return (
              <li key={a.name} className="flex items-center gap-2.5 rounded-[10px] border border-line bg-panel-2 px-3 py-2.5 sm:flex-col sm:items-start sm:gap-1.5">
                <Icon aria-hidden className="size-4 shrink-0 text-ink-2" />
                <span>
                  <span className="block text-[13px] font-semibold text-ink">{a.name}</span>
                  <span className="block text-[12px] text-ink-3">{a.scope}</span>
                </span>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-center text-[12px] text-ink-3">Independent. They never see each other’s answers.</p>
      </div>

      <Connector className="[&>span]:[animation-delay:0.9s]" />

      <ul className="grid gap-2 sm:grid-cols-3">
        {OUTCOMES.map((o) => {
          const Icon = o.icon;
          return (
            <li key={o.label} className={cn("flex items-center gap-2 rounded-[10px] border px-3 py-2 sm:flex-col sm:items-start sm:gap-0.5", o.cls)}>
              <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
                <Icon aria-hidden className="size-4" />
                {o.label}
              </span>
              <span className="text-[12px] opacity-90">{o.text}</span>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex items-center gap-3 border-t border-line pt-4">
        <Telescope aria-hidden className="size-4 shrink-0 text-detect" />
        <p className="text-[13px] text-ink-2">
          Every day, a review looks at the bigger picture and flags patterns no single action shows.
        </p>
      </div>
    </figure>
  );
}
