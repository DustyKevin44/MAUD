import { ArrowRight, Cctv, Gauge, Lock, Scale, ShieldCheck, TrafficCone, Wallet, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui/cn";

/** The speed-camera picture, spelled out: road rules on one side, the same idea for AI agents on the other. */
const PAIRS: Array<{ road: { icon: LucideIcon; label: string }; agent: { icon: LucideIcon; label: string; example: string }; hero?: boolean }> = [
  {
    road: { icon: Gauge, label: "Speed limit" },
    agent: { icon: Wallet, label: "Spending limits", example: "No payment over 15 000 kr without the owner’s OK." },
  },
  {
    road: { icon: ShieldCheck, label: "Seat belt" },
    agent: { icon: Lock, label: "Personal data", example: "Salaries stay in the private channel." },
  },
  {
    road: { icon: TrafficCone, label: "Traffic law" },
    agent: { icon: Scale, label: "The law", example: "Rest days, honest ads, no price fixing." },
  },
  {
    road: { icon: Cctv, label: "Speed camera" },
    agent: { icon: Cctv, label: "MAUD", example: "Checks every action. Silent until it matters." },
    hero: true,
  },
];

export function RoadRules() {
  return (
    <section aria-labelledby="road-title" className="grid items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-16">
      <div>
        <p className="text-eyebrow uppercase text-accent">Why a speed camera?</p>
        <h2 id="road-title" className="text-balance mt-2 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[40px]">
          Good drivers never notice the camera.
        </h2>
        <p className="mt-4 text-[17px] text-ink-2">
          Roads have speed limits, seat belts and traffic laws, and cameras that make sure they are followed. Nobody drives worse
          because of them. They are what makes the road safe enough for everyone to drive.
        </p>
        <p className="mt-3 text-[17px] text-ink-2">
          AI agents have rules too: the company handbook and the law. But today, <strong className="font-semibold text-ink">nobody is checking</strong>.
        </p>
        <div className="mt-6 flex items-start gap-3 rounded-[14px] border border-accent-line bg-accent-wash px-4 py-3.5">
          <Zap aria-hidden className="mt-0.5 size-5 shrink-0 text-accent" />
          <p className="text-[16px] text-ink">
            <strong className="font-semibold">One difference:</strong> our camera flashes <em className="not-italic underline decoration-accent decoration-2 underline-offset-4">before</em> the speeding, not after. The mistake is caught before it happens.
          </p>
        </div>
      </div>

      <div className="rounded-[20px] border border-line bg-panel p-3 sm:p-4">
        <div className="hidden grid-cols-[minmax(0,0.8fr)_1.5rem_minmax(0,1.6fr)] gap-x-4 px-3 pb-2 pt-1 text-eyebrow uppercase text-ink-3 sm:grid">
          <span>On the road</span>
          <span aria-hidden />
          <span>For AI agents</span>
        </div>
        <ul className="flex flex-col gap-2">
          {PAIRS.map((p) => {
            const RoadIcon = p.road.icon;
            const AgentIcon = p.agent.icon;
            return (
              <li
                key={p.road.label}
                className={cn(
                  "grid gap-2 rounded-[12px] border px-3 py-3 sm:grid-cols-[minmax(0,0.8fr)_1.5rem_minmax(0,1.6fr)] sm:items-center sm:gap-x-4",
                  p.hero ? "border-accent-line bg-accent-wash" : "border-line bg-panel-2",
                )}
              >
                <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-ink-3 sm:text-[15px]">
                  <RoadIcon aria-hidden className="size-4 shrink-0" />
                  <span className="sm:truncate">
                    <span className="sr-only">On the road: </span>
                    {p.road.label}
                  </span>
                  <ArrowRight aria-hidden className={cn("size-3.5 sm:hidden", p.hero ? "text-accent" : "text-ink-4")} />
                </span>
                <ArrowRight aria-hidden className={cn("hidden size-4 sm:block", p.hero ? "text-accent" : "text-ink-4")} />
                <span className="flex min-w-0 items-start gap-2.5">
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-[9px]",
                      p.hero ? "bg-accent-strong text-white" : "bg-panel text-ink-2 ring-1 ring-line",
                    )}
                  >
                    <AgentIcon aria-hidden className="size-4" />
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block text-[15px] font-semibold", p.hero ? "font-brand uppercase tracking-[0.12em] text-ink" : "text-ink")}>
                      {p.agent.label}
                    </span>
                    <span className="block text-[13px] text-ink-3 sm:text-[14px]">{p.agent.example}</span>
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
