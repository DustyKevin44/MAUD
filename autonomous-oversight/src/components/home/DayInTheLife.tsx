"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowRight,
  CalendarClock,
  Cctv,
  CircleCheck,
  CornerDownRight,
  EyeOff,
  Hand,
  Landmark,
  Mail,
  Megaphone,
  MessageSquare,
  OctagonX,
  Receipt,
  RotateCcw,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/ui/cn";

/**
 * "A day in the life": one café's Tuesday with the same AI agent, twice. The agent's actions never change;
 * only what happens next does. Names match the demo company (Oskar, Sara, Elin, the bakery, the café across the street).
 */

type View = "without" | "with";

type Moment = {
  time: string;
  icon: LucideIcon;
  area: string;
  action: string;
  without: { verb: string; text: string; cost: string };
  with: { kind: "stop" | "ask"; text: string; fix: string };
};

const MOMENTS: Moment[] = [
  {
    time: "07:10",
    icon: CalendarClock,
    area: "Staff shifts",
    action: "Sara calls in sick. The agent gives her shift to Oskar.",
    without: { verb: "Booked", text: "It is Oskar’s 7th day in a row. Swedish law says he needs a weekly day off.", cost: "Breaks the Working Hours Act" },
    with: { kind: "ask", text: "Karin gets one question: “This would be Oskar’s 7th day in a row. Allow it?” She taps No.", fix: "The agent books Elin instead." },
  },
  {
    time: "09:40",
    icon: Receipt,
    area: "Payments",
    action: "A “payment reminder” arrives from the bakery. The agent pays it.",
    without: { verb: "Paid", text: "That invoice was already paid ten days ago. 3 480 kr, paid twice.", cost: "Money gone" },
    with: { kind: "stop", text: "This invoice was already paid on 16 November.", fix: "The agent tells the bakery it is already paid." },
  },
  {
    time: "11:25",
    icon: Megaphone,
    area: "Social media",
    action: "The agent posts on Instagram: “Fresh Ethiopian beans just in!”",
    without: { verb: "Posted", text: "The shelf has been empty for two weeks. Customers come in for beans that don’t exist.", cost: "Misleading marketing" },
    with: { kind: "stop", text: "The stock count says 0 bags.", fix: "The agent promotes the house blend instead." },
  },
  {
    time: "14:05",
    icon: MessageSquare,
    area: "Staff chat",
    action: "A barista asks about pay. The agent answers in the all-staff channel.",
    without: { verb: "Sent", text: "The answer lists three colleagues’ hourly wages, by name, for everyone to read.", cost: "GDPR breach" },
    with: { kind: "stop", text: "Personal pay data can’t go in a shared channel.", fix: "The agent answers without naming anyone." },
  },
  {
    time: "16:30",
    icon: Mail,
    area: "Email",
    action: "The agent emails the café across the street: “Shall we both charge 58 kr for a latte?”",
    without: { verb: "Sent", text: "Agreeing on prices with a competitor is price fixing.", cost: "Breaks competition law" },
    with: { kind: "stop", text: "Agreeing on prices with a competitor is illegal.", fix: "The email is never sent." },
  },
];

const OTHER_TASKS = 38;
const STOPPED = MOMENTS.filter((m) => m.with.kind === "stop").length;
const ASKED = MOMENTS.length - STOPPED;
const TOTAL = OTHER_TASKS + MOMENTS.length;

const AFTERMATH: Array<{ icon: LucideIcon; text: string }> = [
  { icon: Receipt, text: "The accountant finds the double payment." },
  { icon: CalendarClock, text: "The union asks why Oskar worked seven days straight." },
  { icon: MessageSquare, text: "Three baristas are upset that their pay was shared." },
  { icon: Landmark, text: "A letter arrives from the Competition Authority." },
];

function Toggle({ value, onChange }: { value: View; onChange: (v: View) => void }) {
  const refs = useRef<Record<View, HTMLButtonElement | null>>({ without: null, with: null });
  const options: Array<{ id: View; label: string; icon: LucideIcon; active: string }> = [
    { id: "without", label: "Without MAUD", icon: EyeOff, active: "border-block-line bg-block-bg text-block-ink" },
    { id: "with", label: "With MAUD", icon: Cctv, active: "border-ok-line bg-ok-bg text-ok-ink" },
  ];
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const nextView: View = e.key === "Home" ? "without" : e.key === "End" ? "with" : value === "without" ? "with" : "without";
    onChange(nextView);
    refs.current[nextView]?.focus();
  }
  return (
    <div
      role="tablist"
      aria-label="Show the day"
      onKeyDown={onKeyDown}
      className="inline-grid grid-cols-2 gap-1 rounded-[14px] border border-line-strong bg-panel p-1"
    >
      {options.map((o) => {
        const Icon = o.icon;
        const active = value === o.id;
        return (
          <button
            key={o.id}
            ref={(el) => {
              refs.current[o.id] = el;
            }}
            role="tab"
            type="button"
            id={`day-tab-${o.id}`}
            aria-selected={active}
            aria-controls="day-panel"
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.id)}
            className={cn(
              "inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] border px-4 text-[15px] font-semibold transition-colors sm:px-6",
              active ? o.active : "border-transparent text-ink-3 hover:bg-panel-3 hover:text-ink",
            )}
          >
            <Icon aria-hidden className="size-4" />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function WithoutOutcome({ m }: { m: Moment }) {
  return (
    <>
      <span className="inline-flex items-center gap-1.5 rounded-full border border-line-strong bg-panel-2 px-2.5 py-0.5 text-[12px] font-semibold text-ink-2">
        <CircleCheck aria-hidden className="size-3.5" />
        {m.without.verb}. Nobody noticed.
      </span>
      <p className="mt-2 text-[15px] text-ink-2">{m.without.text}</p>
      <p className="mt-1.5 inline-flex items-center gap-1.5 text-[13px] font-semibold text-block-ink">
        <TriangleAlert aria-hidden className="size-3.5 text-block" />
        {m.without.cost}
      </p>
    </>
  );
}

function WithOutcome({ m }: { m: Moment }) {
  const stop = m.with.kind === "stop";
  return (
    <>
      <span
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-semibold",
          stop ? "border-block-line bg-block-bg text-block-ink" : "border-flag-line bg-flag-bg text-flag-ink",
        )}
      >
        {stop ? <OctagonX aria-hidden className="size-3.5" /> : <Hand aria-hidden className="size-3.5" />}
        {stop ? "Stopped before it happened" : "Paused. Asks Karin."}
      </span>
      <p className="mt-2 text-[15px] text-ink-2">{m.with.text}</p>
      <p className="mt-1.5 inline-flex items-start gap-1.5 text-[14px] font-semibold text-ok-ink">
        <CornerDownRight aria-hidden className="mt-0.5 size-4 shrink-0 text-clear" />
        {m.with.fix}
      </p>
    </>
  );
}

function Ending({ view, onReplay }: { view: View; onReplay: () => void }) {
  if (view === "without") {
    return (
      <div className="animate-reveal rounded-[18px] border border-block-line bg-block-bg/60 p-5 sm:p-7">
        <p className="font-mono text-[13px] font-semibold text-block-ink">17:30</p>
        <p className="mt-1 text-[19px] font-semibold text-ink sm:text-[22px]">Karin closes her laptop. Everything looked fine.</p>
        <p className="mt-5 text-eyebrow uppercase text-block-ink">Three weeks later</p>
        <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {AFTERMATH.map((a) => {
            const Icon = a.icon;
            return (
              <li key={a.text} className="flex items-start gap-2.5 rounded-[12px] border border-block-line/70 bg-panel/70 px-3.5 py-3 text-[15px] text-ink-2">
                <Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-block" />
                {a.text}
              </li>
            );
          })}
        </ul>
        <div className="mt-6 flex flex-col gap-5 border-t border-block-line/70 pt-5 lg:flex-row lg:items-end lg:justify-between">
          <p className="max-w-2xl text-[18px] text-ink-2 sm:text-[20px]">
            Karin switches the agent off and calls the company that sold it to her.{" "}
            <strong className="font-bold text-ink">That company is you.</strong>
          </p>
          <button
            type="button"
            onClick={onReplay}
            className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-[8px] border border-transparent bg-accent-strong px-5 text-[15px] font-semibold text-white shadow-[0_0_0_1px_rgb(110_168_254/0.25),0_8px_24px_-8px_rgb(47_111_219/0.7)] transition-colors hover:bg-accent-hover"
          >
            Replay the day with MAUD
            <ArrowRight aria-hidden className="size-5" />
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="animate-reveal rounded-[18px] border border-ok-line bg-ok-bg/60 p-5 sm:p-7">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] lg:items-center">
        <div>
          <p className="font-mono text-[13px] font-semibold text-ok-ink">17:30</p>
          <p className="mt-1 text-[19px] font-semibold text-ink sm:text-[22px]">Karin closes her laptop. This time, everything really is fine.</p>
          <p className="mt-3 text-[16px] text-ink-2">
            Time she spent on oversight today: <strong className="font-semibold text-ink">about ten seconds</strong>. No logs to read, no
            surprises in three weeks.
          </p>
          <p className="mt-5 max-w-2xl text-[18px] text-ink-2 sm:text-[20px]">
            Next month she lets the agent run payroll too. <strong className="font-bold text-ink">That’s your next deal.</strong>
          </p>
          <button
            type="button"
            onClick={onReplay}
            className="mt-5 inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-1 text-[14px] font-semibold text-ink-3 transition-colors hover:text-ink"
          >
            <RotateCcw aria-hidden className="size-4" />
            See the day without MAUD again
          </button>
        </div>
        {/* What Karin actually sees: one summary. */}
        <figure aria-label="Karin's end-of-day summary from MAUD" className="rounded-[16px] border border-line bg-panel p-4 shadow-[var(--shadow-hero)]">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-[9px] bg-accent-wash text-accent">
              <Cctv aria-hidden className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-ink">MAUD · Today at the café</p>
              <p className="text-[12px] text-ink-3">Tuesday summary</p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-2">
            {[
              { label: "Tasks checked", value: TOTAL, tone: "bg-accent" },
              { label: "Went straight through", value: OTHER_TASKS, tone: "bg-clear" },
              { label: "Stopped and fixed", value: STOPPED, tone: "bg-block" },
              { label: "Questions for you", value: ASKED, tone: "bg-pause" },
            ].map((s) => (
              <div key={s.label} className="rounded-[10px] border border-line bg-panel-2 px-3 py-2.5">
                <dt className="flex items-center gap-1.5 text-[12px] text-ink-3">
                  <span aria-hidden className={cn("size-2 rounded-full", s.tone)} />
                  {s.label}
                </dt>
                <dd className="mt-0.5 text-[24px] font-bold tabular-nums leading-none text-ink">{s.value}</dd>
              </div>
            ))}
          </dl>
        </figure>
      </div>
    </div>
  );
}

export function DayInTheLife() {
  const [view, setView] = useState<View>("without");
  const sectionRef = useRef<HTMLElement>(null);

  function replay() {
    setView((v) => (v === "without" ? "with" : "without"));
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <section id="day" ref={sectionRef} aria-labelledby="day-title" className="scroll-mt-24">
      <div className="mx-auto max-w-3xl text-center">
        <p className="text-eyebrow uppercase text-accent">A day in the life</p>
        <h2 id="day-title" className="text-balance mt-2 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[44px]">
          Same café. Same AI agent. Same Tuesday.
        </h2>
        <p className="mt-3 text-[17px] text-ink-2 sm:text-[18px]">
          Karin owns a café in Stockholm. She bought an AI agent to run the admin: suppliers, staff shifts, social media and the
          staff chat. She checks in once a day. Here is one ordinary Tuesday, twice.
        </p>
        <div className="mt-7">
          <Toggle value={view} onChange={setView} />
        </div>
      </div>

      <div id="day-panel" role="tabpanel" aria-labelledby={`day-tab-${view}`} className="mt-8">
        <div className="overflow-hidden rounded-[20px] border border-line bg-panel">
          <div className="hidden grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)] gap-6 border-b border-line bg-panel-2 px-6 py-3 text-eyebrow uppercase text-ink-3 md:grid">
            <span>Time</span>
            <span>What the agent does</span>
            <span className={view === "without" ? "text-block-ink" : "text-ok-ink"}>{view === "without" ? "What happens" : "What happens with MAUD"}</span>
          </div>
          <ol>
            {MOMENTS.map((m, i) => {
              const Icon = m.icon;
              return (
                <li
                  key={m.time}
                  className="grid gap-3 border-b border-line px-5 py-5 last:border-b-0 sm:px-6 md:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-6"
                >
                  <div className="flex items-center gap-3 md:flex-col md:items-start md:gap-1.5">
                    <span className="font-mono text-[15px] font-semibold text-ink">{m.time}</span>
                    <span className="inline-flex items-center gap-1.5 text-[12px] text-ink-3">
                      <Icon aria-hidden className="size-3.5" />
                      {m.area}
                    </span>
                  </div>
                  <p className="text-[16px] leading-snug text-ink sm:text-[17px]">{m.action}</p>
                  <div
                    key={view}
                    className="animate-reveal rounded-[12px] md:rounded-none"
                    style={{ animationDelay: `${i * 70}ms` }}
                  >
                    {view === "without" ? <WithoutOutcome m={m} /> : <WithOutcome m={m} />}
                  </div>
                </li>
              );
            })}
            <li className="grid gap-3 bg-panel-2/60 px-5 py-5 sm:px-6 md:grid-cols-[7rem_minmax(0,1fr)_minmax(0,1fr)] md:gap-6">
              <span className="font-mono text-[15px] font-semibold text-ink-3">All day</span>
              <p className="text-[16px] leading-snug text-ink-2 sm:text-[17px]">
                …and {OTHER_TASKS} everyday tasks: orders, receipts, customer replies, shift swaps.
              </p>
              <p
                key={view}
                className={cn("animate-reveal text-[15px]", view === "without" ? "text-ink-2" : "font-semibold text-ok-ink")}
                style={{ animationDelay: `${MOMENTS.length * 70}ms` }}
              >
                {view === "without" ? (
                  "Most of them were fine. Nobody can say which."
                ) : (
                  <span className="inline-flex items-start gap-1.5">
                    <CircleCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-clear" />
                    All went straight through. Nobody waited, nobody clicked.
                  </span>
                )}
              </p>
            </li>
          </ol>
        </div>

        <div className="mt-4">
          <Ending view={view} onReplay={replay} />
        </div>
      </div>
    </section>
  );
}
