import { FileCheck2, Handshake, KeyRound, Layers, type LucideIcon } from "lucide-react";

/** The pitch to the main customer: companies that build AI agents and sell them to other companies. */
const WINS: Array<{ icon: LucideIcon; title: string; body: string }> = [
  {
    icon: Handshake,
    title: "Win the trust question",
    body: "Show the camera in the sales meeting. Owners, lawyers and risk teams say yes sooner.",
  },
  {
    icon: KeyRound,
    title: "Get handed more keys",
    body: "Customers let agents touch payments, staff and marketing once someone is watching. More autonomy means more value and bigger contracts.",
  },
  {
    icon: FileCheck2,
    title: "Proof on file",
    body: "Every check is saved with the rule behind it. When a customer, an auditor or the EU AI Act asks for human oversight, you can show it.",
  },
  {
    icon: Layers,
    title: "Build it once",
    body: "One layer for all your customers. Stop hand-building guardrails for each new deal.",
  },
];

export function ForBuilders() {
  return (
    <section aria-labelledby="builders-title" className="relative overflow-hidden rounded-[24px] border border-line bg-panel px-5 py-10 sm:px-10 sm:py-14">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(40rem_18rem_at_0%_0%,rgb(110_168_254/0.12),transparent_70%)]" />
      <div className="relative grid gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14">
        <div>
          <p className="text-eyebrow uppercase text-accent">For companies that build AI agents</p>
          <h2 id="builders-title" className="text-balance mt-2 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[40px]">
            Sell agents your customers dare to switch on.
          </h2>
          <p className="mt-4 text-[17px] text-ink-2">Every customer asks the same question before they sign:</p>
          <blockquote className="mt-3 border-l-2 border-accent pl-4 text-[20px] font-semibold text-ink sm:text-[22px]">
            “What if it does something stupid?”
          </blockquote>
          <p className="mt-4 text-[17px] text-ink-2">
            Today the honest answer is “then you find out later”. MAUD gives you a better one:{" "}
            <strong className="font-semibold text-ink">every action is checked before it happens.</strong>
          </p>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {WINS.map((w) => {
            const Icon = w.icon;
            return (
              <li key={w.title} className="rounded-[16px] border border-line bg-panel-2 p-5">
                <Icon aria-hidden className="size-5 text-accent" />
                <h3 className="mt-3 text-[17px] font-semibold text-ink">{w.title}</h3>
                <p className="mt-1.5 text-[15px] text-ink-2">{w.body}</p>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
