import { ArrowRight, Plug, ShieldCheck, UserCheck, type LucideIcon } from "lucide-react";

const STEPS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  { icon: Plug, title: "Connect your agents", body: "One setting links your Claude agents to Oversight. Their work stays the same." },
  { icon: ShieldCheck, title: "Every action is checked first", body: "Your handbook, Swedish law & GDPR and the EU AI Act, each checked separately, before anything happens." },
  { icon: UserCheck, title: "You handle what matters", body: "Clear rule breaks are blocked. Unclear cases wait for your OK. Everything else just runs." },
];

export function HowItWorks() {
  return (
    <section aria-labelledby="how-title">
      <div className="mb-6 max-w-2xl">
        <p className="text-eyebrow uppercase text-accent">How it works</p>
        <h2 id="how-title" className="mt-2 text-[28px] font-bold leading-tight tracking-tight text-ink sm:text-[36px]">
          Three steps, no new habits
        </h2>
      </div>
      <ol className="grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className="relative rounded-[18px] border border-line bg-panel p-6">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-[12px] border border-accent-line bg-accent-wash text-accent">
                  <Icon aria-hidden className="size-5" />
                </span>
                <span aria-hidden className="text-[40px] font-bold leading-none text-panel-3">
                  {i + 1}
                </span>
              </div>
              <h3 className="mt-5 text-[19px] font-semibold text-ink">{s.title}</h3>
              <p className="mt-1.5 text-[15px] text-ink-2">{s.body}</p>
              {i < STEPS.length - 1 ? (
                <ArrowRight aria-hidden className="absolute -right-[18px] top-1/2 z-10 hidden size-5 -translate-y-1/2 text-ink-4 md:block" />
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
