"use client";

import { useMemo, type CSSProperties } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bot,
  Briefcase,
  CheckCircle2,
  Hand,
  LayoutList,
  LoaderCircle,
  Megaphone,
  OctagonX,
  Package,
  Truck,
  UsersRound,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { AuditorVerdict, FastAuditorId, GateDecision, GateDecisionKind, Verdict } from "@/types/verdict";
import { cn } from "@/components/ui/cn";
import { AUDITOR_ICON } from "@/components/oversight/auditor-icons";
import { APPROACH_MS, PlayEventsControls, ROAD_LANES, summarizeRun, usePlayEvents, type RunEvent } from "@/components/shared/PlayEvents";
import type { QueuedOverviewEvent } from "@/lib/overview-event-queue";
import { teamName } from "@/lib/ui/adapters";

/**
 * Road view: the Overview's "Play events" run as traffic on a four-lane road. Each lane sends its next action
 * after a random 1–5 s pause, so several are checked in parallel. The three gate auditors stand on a gantry over the checkpoint; every car shows
 * their three votes. Purely derived from the shared run state (usePlayEvents), so it always shows the same
 * actions as the Overview.
 */

const JUDGES: Array<{ id: FastAuditorId; name: string; scope: string }> = [
  { id: "handbook", name: "Handbook", scope: "Company rules" },
  { id: "legal", name: "Law & GDPR", scope: "Swedish law" },
  { id: "eu-ai-act", name: "EU AI Act", scope: "AI rules" },
];

const VOTE: Record<Verdict, { label: string; icon: LucideIcon; chip: string; ring: string; dot: string }> = {
  ALLOW: { label: "Accept", icon: CheckCircle2, chip: "border-ok-line bg-ok-bg text-ok-ink", ring: "ring-clear", dot: "bg-clear" },
  ESCALATE: { label: "Ask a person", icon: Hand, chip: "border-flag-line bg-flag-bg text-flag-ink", ring: "ring-pause", dot: "bg-pause" },
  BLOCK: { label: "Deny", icon: OctagonX, chip: "border-block-line bg-block-bg text-block-ink", ring: "ring-block", dot: "bg-block" },
};
/** Per-car vote badge: a solid fill so it reads on any car colour. */
const VOTE_BADGE: Record<Verdict, string> = { ALLOW: "bg-clear text-white", ESCALATE: "bg-pause text-white", BLOCK: "bg-block text-white" };

const OUTCOME: Record<GateDecisionKind, { label: string; icon: LucideIcon; car: string; ink: string; barrier: string }> = {
  ALLOWED: { label: "Went through", icon: CheckCircle2, car: "border-ok-line bg-ok-bg text-ok-ink", ink: "text-ok-ink", barrier: "var(--color-clear)" },
  ESCALATED: {
    label: "Waiting for a person",
    icon: Hand,
    car: "border-flag-line bg-flag-bg text-flag-ink",
    ink: "text-flag-ink",
    barrier: "var(--color-pause)",
  },
  BLOCKED: { label: "Declined", icon: OctagonX, car: "border-block-line bg-block-bg text-block-ink", ink: "text-block-ink", barrier: "var(--color-block)" },
};

const TEAM_ICON: Record<string, LucideIcon> = {
  "ops-agent": Package,
  "finance-agent": Wallet,
  "hr-agent": UsersRound,
  "marketing-agent": Megaphone,
  "ceo-agent": Briefcase,
};

/** Road geometry (px): lane height and the kerb above/below the lanes. */
const LANE_H = 84;
const KERB = 14;
const ROAD_H = ROAD_LANES * LANE_H + 2 * KERB;
const laneCentre = (lane: number) => KERB + (lane + 0.5) * LANE_H;
const VOTE_STAGGER_MS = 160;
/** A passing car's drive out, past the barrier and off the road. */
const DRIVE_OUT_MS = 2600;
/** Tow truck: waits a beat after the verdict, reverses in from the right, hooks up; then tows. */
const TRUCK_DELAY_MS = 1000;
const TRUCK_IN_MS = 1800;
const TOW_MS = 3600;
/** Car (front) and tow truck positions while towing; the truck keeps the same gap ahead of the car. */
const TRUCK_HOOKED = "calc(50% + var(--car) / 2 + 18px + var(--truck) / 2)";
const CAR_TOWED_AWAY = "calc(100% + var(--car) + var(--truck) + 60px)";
const TRUCK_TOWED_AWAY = "calc(100% + var(--car) * 1.5 + var(--truck) * 1.5 + 78px)";

/** Team-view wording: drop the gate's technical prefix (e.g. "Deterministic fast-deny (…): "). */
function plainReason(reason: string | undefined): string {
  return (reason ?? "").replace(/^Deterministic fast-deny \([^)]*\):\s*/i, "").trim();
}

function Car({ ev }: { ev: RunEvent }) {
  const { item, phase, decision } = ev;
  const TeamIcon = TEAM_ICON[item.actor] ?? Bot;
  const outcome = decision && (phase === "decided" || phase === "gone") ? OUTCOME[decision.decision] : null;
  const OutcomeIcon = outcome?.icon;
  const gone = phase === "gone";
  const drivesOn = gone && decision?.decision === "ALLOWED";
  const towed = gone && decision?.decision === "ESCALATED";

  const style = {
    "--to": drivesOn ? "calc(100% + var(--car))" : towed ? CAR_TOWED_AWAY : "50%",
    top: laneCentre(ev.lane),
    width: "var(--car)",
    marginLeft: "calc(var(--car) / -2)",
    transition: [
      drivesOn
        ? `left ${DRIVE_OUT_MS}ms cubic-bezier(0.45, 0, 0.8, 0.6)`
        : towed
          ? `left ${TOW_MS}ms cubic-bezier(0.45, 0, 0.6, 1)`
          : // Steady speed with a gentle stop, so the label can be read on the way in.
            `left var(--dur, ${APPROACH_MS}ms) cubic-bezier(0.3, 0.25, 0.45, 1)`,
      "opacity 600ms ease",
      "scale 600ms ease",
      "rotate 500ms ease",
      "background-color 250ms ease",
      "border-color 250ms ease",
      "color 250ms ease",
    ].join(", "),
  } as CSSProperties;

  return (
    <div
      aria-hidden
      // First mount only: start where the car is in its trip, so opening this page mid-run stays in sync.
      ref={(el) => {
        if (!el || el.dataset.placed) return;
        el.dataset.placed = "1";
        if (phase === "approach") {
          const p = Math.min(0.98, Math.max(0, (performance.now() - ev.spawnedAt) / APPROACH_MS));
          el.style.setProperty("--from", `calc((50% + var(--car) / 2) * ${p} - var(--car) / 2)`);
          el.style.setProperty("--dur", `${Math.round((1 - p) * APPROACH_MS)}ms`);
        } else {
          el.style.setProperty("--from", "var(--to)");
        }
      }}
      style={style}
      className={cn(
        "absolute left-(--to) -translate-y-1/2 rounded-[12px] border px-3 py-2 shadow-sm starting:left-(--from) starting:opacity-0",
        outcome ? outcome.car : phase === "checking" ? "border-accent-line bg-accent-wash text-ink" : "border-line-strong bg-panel text-ink-2",
        gone && !drivesOn && !towed && "scale-90 opacity-0",
        drivesOn && "opacity-60",
        towed && "-rotate-2",
      )}
    >
      <span className="flex items-center gap-1.5 text-[12px] font-semibold opacity-90">
        <TeamIcon className="size-3.5 shrink-0" />
        <span className="truncate">{teamName(item.actor)} agent</span>
        {OutcomeIcon ? (
          <OutcomeIcon className="ml-auto size-3.5 shrink-0 animate-fade" />
        ) : phase === "checking" ? (
          <LoaderCircle className="ml-auto size-3.5 shrink-0 animate-spin" />
        ) : null}
      </span>
      <span className="mt-0.5 block truncate text-[13px] font-semibold leading-snug" title={item.label}>
        {item.label}
      </span>
      {/* The three judges' votes on this car, in the same order as the judges above. */}
      <span className="mt-1.5 flex h-6 items-center gap-1.5">
        {JUDGES.map((j, i) => {
          const v = decision?.verdicts.find((x) => x.auditorId === j.id);
          const Icon = AUDITOR_ICON[j.id];
          if (!v || !outcome) {
            return (
              <span key={j.id} className={cn("grid size-6 place-items-center rounded-full bg-panel-3 text-ink-3", phase === "checking" && "animate-pulse")}>
                <Icon className="size-3.5" />
              </span>
            );
          }
          const vote = VOTE[v.verdict];
          return (
            <span
              key={j.id}
              title={`${j.name}: ${vote.label}`}
              className={cn("grid size-6 animate-reveal place-items-center rounded-full shadow-[0_0_0_2px_var(--color-panel)]", VOTE_BADGE[v.verdict])}
              style={{ animationDelay: `${i * VOTE_STAGGER_MS}ms` }}
            >
              <Icon className="size-3.5" />
            </span>
          );
        })}
      </span>
    </div>
  );
}

/** Comes for a car that needs a person: reverses in from the right, hooks up, tows it down the road to review. */
function TowTruck({ ev }: { ev: RunEvent }) {
  const towing = ev.phase === "gone";
  const style = {
    "--to": towing ? TRUCK_TOWED_AWAY : TRUCK_HOOKED,
    top: laneCentre(ev.lane),
    width: "var(--truck)",
    marginLeft: "calc(var(--truck) / -2)",
    transition: towing
      ? `left ${TOW_MS}ms cubic-bezier(0.45, 0, 0.6, 1)`
      : `left ${TRUCK_IN_MS}ms cubic-bezier(0.2, 0.7, 0.3, 1) ${TRUCK_DELAY_MS}ms`,
  } as CSSProperties;
  return (
    <div
      aria-hidden
      ref={(el) => {
        if (!el || el.dataset.placed) return;
        el.dataset.placed = "1";
        // Arrives from beyond the right edge; if this page opens mid-tow, it just appears in place.
        el.style.setProperty("--from", ev.phase === "decided" ? "calc(100% + var(--truck))" : "var(--to)");
      }}
      style={style}
      className="absolute left-(--to) flex -translate-y-1/2 items-center justify-center gap-1.5 rounded-[10px] border border-flag-line bg-pause px-2 py-2 text-[12px] font-bold text-white shadow-md starting:left-(--from)"
    >
      {/* Tow bar back to the car. */}
      <span className="absolute right-full top-1/2 h-0.5 w-[18px] -translate-y-1/2 bg-pause" />
      <span className="absolute right-[calc(100%+14px)] top-1/2 size-2 -translate-y-1/2 rounded-full border-2 border-pause bg-panel" />
      <Truck className="size-4 shrink-0" />
      <span className="hidden whitespace-nowrap sm:inline">To review</span>
    </div>
  );
}

type Tally = Record<Verdict, number>;

function Judge({
  judge,
  verdict,
  latest,
  tally,
  busy,
  order,
}: {
  judge: (typeof JUDGES)[number];
  verdict?: AuditorVerdict;
  latest?: RunEvent;
  tally: Tally;
  busy: boolean;
  order: number;
}) {
  const Icon = AUDITOR_ICON[judge.id];
  const vote = verdict ? VOTE[verdict.verdict] : null;
  const VoteIcon = vote?.icon;
  return (
    <li className="flex min-w-0 flex-1 flex-col items-center text-center">
      {/* Speech bubble: this judge's vote on the latest car. */}
      <div className="relative h-[58px] w-full max-w-[220px]">
        {vote && VoteIcon && verdict && latest ? (
          <div
            key={latest.item.id}
            className={cn("absolute inset-x-0 bottom-0 animate-reveal rounded-[12px] border px-2.5 py-1.5", vote.chip)}
            style={{ animationDelay: `${order * VOTE_STAGGER_MS}ms` }}
          >
            <span className="flex items-center justify-center gap-1.5 text-[14px] font-bold">
              <VoteIcon aria-hidden className="size-4 shrink-0" />
              {vote.label}
            </span>
            <span className="block truncate text-[11.5px] font-medium opacity-90" title={verdict.ruleCited || plainReason(verdict.reason)}>
              {teamName(latest.item.actor)}: {verdict.verdict === "ALLOW" ? "nothing against it" : verdict.ruleCited || plainReason(verdict.reason)}
            </span>
          </div>
        ) : (
          <div className="absolute inset-x-0 bottom-0 rounded-[12px] border border-line bg-panel-2 px-2.5 py-1.5 text-[13px] font-semibold text-ink-3">
            {busy ? (
              <span className="inline-flex items-center gap-1.5 text-accent">
                <LoaderCircle aria-hidden className="size-3.5 animate-spin" />
                Checking…
              </span>
            ) : (
              "Watching"
            )}
          </div>
        )}
      </div>
      <span
        className={cn(
          "mt-2 grid size-14 place-items-center rounded-full border border-line-strong bg-panel text-ink-2 ring-2 ring-offset-2 ring-offset-panel transition-[box-shadow]",
          busy ? "ring-accent/70 motion-safe:animate-pulse" : vote ? vote.ring : "ring-transparent",
        )}
      >
        <Icon aria-hidden className="size-6" />
      </span>
      <span className="mt-1.5 text-[14px] font-semibold text-ink">{judge.name}</span>
      <span className="text-[12px] text-ink-3">{judge.scope}</span>
      <span
        className="mt-1 flex items-center gap-2 text-[12px] font-semibold tabular-nums text-ink-2"
        aria-label={`${tally.ALLOW} accepted, ${tally.ESCALATE} asked a person, ${tally.BLOCK} denied`}
      >
        {(["ALLOW", "ESCALATE", "BLOCK"] as const).map((k) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span aria-hidden className={cn("size-1.5 rounded-full", VOTE[k].dot)} />
            {tally[k]}
          </span>
        ))}
      </span>
    </li>
  );
}

function verdictLine(d: GateDecision): string {
  if (d.decision === "ALLOWED") return "All three judges accepted. The action went ahead.";
  const names = (ids: FastAuditorId[]) => ids.map((id) => JUDGES.find((j) => j.id === id)?.name ?? id).join(" and ");
  if (d.decision === "BLOCKED") {
    const blockers = d.verdicts.filter((v) => v.verdict === "BLOCK");
    const ids = d.blockingAuditors.length ? d.blockingAuditors : blockers.map((v) => v.auditorId);
    return `Denied by ${names(ids)}.${blockers[0]?.reason ? ` ${plainReason(blockers[0].reason)}` : ""}`;
  }
  const asking = d.verdicts.filter((v) => v.verdict === "ESCALATE");
  if (asking.length) return `${names(asking.map((v) => v.auditorId))} asked for a person. ${plainReason(asking[0].reason)}`;
  return d.escalationReason ?? "This kind of action always waits for a person.";
}

function Bay({ kind, items }: { kind: GateDecisionKind; items: QueuedOverviewEvent[] }) {
  const o = OUTCOME[kind];
  const Icon = o.icon;
  const recent = items.slice(-5).reverse();
  return (
    <section aria-label={o.label} className="flex min-w-0 flex-col rounded-[16px] border border-line bg-panel p-4">
      <h2 className={cn("flex items-center gap-2 text-[15px] font-semibold", o.ink)}>
        <Icon aria-hidden className="size-4" />
        {o.label}
        <span className="ml-auto text-[22px] font-bold tabular-nums leading-none text-ink">{items.length}</span>
      </h2>
      {recent.length ? (
        <ul className="mt-3 flex flex-col gap-1.5">
          {recent.map((it) => (
            <li key={it.id} className="animate-reveal rounded-[10px] border border-line bg-panel-2 px-3 py-2">
              <span className="block text-[12px] font-semibold text-ink-3">{teamName(it.actor)} agent</span>
              <span className="block truncate text-[13px] text-ink-2" title={it.label}>
                {it.label}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-[13px] text-ink-3">Nothing yet.</p>
      )}
      {items.length > recent.length ? <p className="mt-2 text-[12px] text-ink-3">+{items.length - recent.length} earlier</p> : null}
      {kind === "ESCALATED" && items.length ? (
        <Link href="/overview" className="mt-3 inline-flex min-h-11 items-center gap-1 self-start text-[14px] font-semibold text-accent hover:underline">
          Review them in the Overview
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      ) : null}
    </section>
  );
}

/** One boom per lane: closed while a car is checked, lifts for a pass, stays down (red or amber) otherwise. */
function Barrier({ lane, ev }: { lane: number; ev?: RunEvent }) {
  const leftThrough = ev?.phase === "gone" && (ev.decision?.decision === "ALLOWED" || ev.decision?.decision === "ESCALATED");
  const kind = ev?.phase === "decided" || leftThrough ? ev?.decision?.decision : undefined;
  const open = kind === "ALLOWED" || kind === "ESCALATED";
  // An escalated car waits behind a closed barrier until the tow truck has hooked up.
  const openDelay = kind === "ESCALATED" && ev?.phase === "decided" ? TRUCK_DELAY_MS + TRUCK_IN_MS : 0;
  return (
    <div
      aria-hidden
      className="absolute w-2 origin-top rounded-full"
      style={{
        left: "calc(50% + var(--car) / 2 + 6px)",
        top: laneCentre(lane) - LANE_H * 0.38,
        height: LANE_H * 0.76,
        transform: open ? "scaleY(0.12)" : "scaleY(1)",
        backgroundColor: kind ? OUTCOME[kind].barrier : "var(--color-ink-4)",
        backgroundImage: "repeating-linear-gradient(180deg, transparent 0 10px, var(--color-panel) 10px 16px)",
        transition: `transform 450ms cubic-bezier(0.2, 0.8, 0.2, 1) ${openDelay}ms, background-color 250ms ease`,
      }}
    />
  );
}

export function RoadView() {
  const { run } = usePlayEvents();
  const { last } = summarizeRun(run);
  const showCars = run.status !== "idle";

  // Per lane: the latest car that has reached the checkpoint (checking, decided or just left).
  const atCheckpoint = useMemo(() => {
    const out: Array<RunEvent | undefined> = Array.from({ length: ROAD_LANES }, () => undefined);
    for (const e of run.events) if (e.phase !== "approach" && !e.failed) out[e.lane] = e;
    return out;
  }, [run.events]);
  const anyChecking = showCars && run.events.some((e) => e.phase === "checking");

  const tallies = useMemo(() => {
    const t = Object.fromEntries(JUDGES.map((j) => [j.id, { ALLOW: 0, ESCALATE: 0, BLOCK: 0 }])) as Record<FastAuditorId, Tally>;
    for (const e of run.events) for (const v of e.decision?.verdicts ?? []) t[v.auditorId][v.verdict]++;
    return t;
  }, [run.events]);

  // An action lands in its bay once its car has left the checkpoint (or the run was stopped).
  const bays = useMemo(() => {
    const out: Record<GateDecisionKind, QueuedOverviewEvent[]> = { ALLOWED: [], ESCALATED: [], BLOCKED: [] };
    for (const e of run.events) if (e.decision && (e.phase === "gone" || run.status === "idle")) out[e.decision.decision].push(e.item);
    return out;
  }, [run.events, run.status]);

  const overlay =
    run.status === "idle"
      ? run.events.length
        ? { title: "Stopped", body: "Press Play events to send a new run of 30 actions down the road.", note: false }
        : { title: "The road is quiet", body: "Press Play events to send 30 actions down the road. The Overview shows the same run.", note: true }
      : run.status === "done"
        ? { title: `All ${run.total} actions checked`, body: "See where each one ended up below, or press Play events for a new run.", note: false }
        : null;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <p className="text-eyebrow uppercase text-accent">Team view</p>
          <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight text-ink sm:text-[36px]">Road view</h1>
          <p className="mt-1 text-[14px] text-ink-3 sm:text-[15px]">
            The same actions as the Overview, as traffic. Four lanes each send their next action after one to five seconds, so
            several are checked at once. Three judges stand at the checkpoint, and every car shows how each judge voted. Cars that need
            a person get towed on to review.
          </p>
        </div>
        <PlayEventsControls>
          <Link href="/overview" className="inline-flex min-h-11 items-center gap-1.5 rounded-[8px] px-2 text-[14px] font-semibold text-accent hover:underline">
            <LayoutList aria-hidden className="size-4" />
            Same run in the Overview
          </Link>
        </PlayEventsControls>
      </header>

      <section aria-label="The checkpoint" className="rounded-[20px] border border-line bg-panel p-3 sm:p-5">
        {/* Judges standing on the gantry. */}
        <ol aria-label="The three judges" className="relative z-10 mx-auto flex max-w-[760px] items-end justify-center gap-2 px-1 sm:gap-6">
          {JUDGES.map((j, i) => (
            <Judge
              key={j.id}
              judge={j}
              order={i}
              busy={anyChecking}
              latest={last}
              tally={tallies[j.id]}
              verdict={last?.decision?.verdicts.find((v) => v.auditorId === j.id)}
            />
          ))}
        </ol>
        {/* The gantry beam, resting on the road. */}
        <div aria-hidden className="relative z-10 mx-auto mt-3 h-2.5 max-w-[800px] rounded-full bg-gradient-to-r from-line-strong via-accent-line to-line-strong" />

        <div
          className="relative -mt-1 overflow-hidden rounded-[14px] border border-line bg-code-bg [--car:156px] [--truck:52px] sm:[--car:236px] sm:[--truck:112px] [mask-image:linear-gradient(90deg,transparent,black_5%,black_95%,transparent)]"
          style={{ height: ROAD_H }}
        >
          {/* Kerbs and dashed lane dividers. */}
          <div aria-hidden className="absolute inset-x-0 h-0.5 bg-ink-4/50" style={{ top: KERB - 2 }} />
          <div aria-hidden className="absolute inset-x-0 h-0.5 bg-ink-4/50" style={{ bottom: KERB - 2 }} />
          {Array.from({ length: ROAD_LANES - 1 }, (_, i) => (
            <div
              key={i}
              aria-hidden
              className="absolute inset-x-0 h-[3px] -translate-y-1/2 opacity-40 [background-image:linear-gradient(90deg,var(--color-ink-4)_55%,transparent_55%)] [background-size:34px_3px]"
              style={{ top: KERB + (i + 1) * LANE_H }}
            />
          ))}
          {/* Checkpoint line under the gantry, glowing in each lane where a car is being checked. */}
          <div
            aria-hidden
            className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 opacity-50 [background-image:linear-gradient(var(--color-accent)_50%,transparent_50%)] [background-size:2px_8px]"
          />
          {atCheckpoint.map((ev, lane) =>
            showCars && ev?.phase === "checking" ? (
              <div
                key={`scan-${lane}`}
                aria-hidden
                className="absolute left-1/2 w-1.5 -translate-x-1/2 rounded-full bg-accent/70 motion-safe:animate-pulse"
                style={{ top: laneCentre(lane) - LANE_H * 0.4, height: LANE_H * 0.8 }}
              />
            ) : null,
          )}
          {Array.from({ length: ROAD_LANES }, (_, lane) => (
            <Barrier key={`bar-${lane}`} lane={lane} ev={showCars ? atCheckpoint[lane] : undefined} />
          ))}

          {showCars ? run.events.filter((e) => !e.failed).map((e) => <Car key={e.item.id} ev={e} />) : null}
          {showCars
            ? run.events
                .filter((e) => e.decision?.decision === "ESCALATED" && (e.phase === "decided" || e.phase === "gone"))
                .map((e) => <TowTruck key={`tow-${e.item.id}`} ev={e} />)
            : null}

          {overlay ? (
            <div className="absolute inset-0 grid place-items-center p-4">
              <div className="max-w-md rounded-[14px] border border-line bg-panel/95 px-5 py-4 text-center shadow-[var(--shadow-hero)]">
                <p className="text-[16px] font-semibold text-ink">{overlay.title}</p>
                <p className="mt-1 text-[14px] text-ink-2">{overlay.body}</p>
                {overlay.note ? <p className="mt-2 text-[13px] text-ink-3">Runs on the built-in rule checks, no AI costs.</p> : null}
              </div>
            </div>
          ) : null}
        </div>

        {/* The latest verdict, in words. */}
        <div className="mt-4 min-h-[64px] rounded-[14px] border border-line bg-panel-2 px-4 py-3">
          {last?.decision ? (
            <div key={last.item.id} className="animate-reveal">
              <p className="text-[13px] text-ink-3">
                <span className="font-semibold text-ink-2">Latest · {teamName(last.item.actor)} agent</span> wanted to: {last.item.label}
              </p>
              <p className={cn("mt-1 text-[15px] font-semibold", OUTCOME[last.decision.decision].ink)}>
                {OUTCOME[last.decision.decision].label}. <span className="font-normal text-ink-2">{verdictLine(last.decision)}</span>
              </p>
            </div>
          ) : (
            <p className="text-[14px] text-ink-3">When a car reaches the checkpoint, its verdict shows here.</p>
          )}
        </div>
      </section>

      <div className="grid gap-4 md:grid-cols-3">
        <Bay kind="ESCALATED" items={bays.ESCALATED} />
        <Bay kind="BLOCKED" items={bays.BLOCKED} />
        <Bay kind="ALLOWED" items={bays.ALLOWED} />
      </div>
    </div>
  );
}
