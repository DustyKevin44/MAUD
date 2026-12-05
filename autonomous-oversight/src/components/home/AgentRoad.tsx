"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CalendarClock,
  Cctv,
  CircleCheck,
  Coffee,
  Hand,
  Mail,
  Megaphone,
  MessageSquare,
  OctagonX,
  Package,
  Receipt,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useMediaQuery } from "@/components/oversight/use-media-query";

/**
 * Hero picture: an agent's actions drive down a road past MAUD, the speed camera. Most go straight through
 * (and turn green), a few are stopped at the camera before they happen, and grey areas wait for a person.
 * Pure illustration: no data, no API.
 */

type Kind = "ok" | "stop" | "ask";
type Trip = { icon: LucideIcon; label: string; kind: Kind; reason?: string; resolution?: string };

const TRIPS: Trip[] = [
  { icon: Receipt, label: "Pay bakery 3 480 kr", kind: "ok" },
  { icon: CalendarClock, label: "Swap Friday shifts", kind: "ok" },
  { icon: Mail, label: "Reply to a customer", kind: "ok" },
  { icon: Receipt, label: "Pay that invoice again", kind: "stop", reason: "Already paid on 16 Nov" },
  { icon: Package, label: "Order 20 L oat milk", kind: "ok" },
  { icon: Megaphone, label: "Post the weekend menu", kind: "ok" },
  { icon: Coffee, label: "Update latte price", kind: "ok" },
  { icon: Receipt, label: "Pay 18 500 kr for a grinder", kind: "ask", reason: "Over 15 000 kr: owner's OK", resolution: "Owner said yes" },
  { icon: Mail, label: "Send supplier order", kind: "ok" },
  { icon: MessageSquare, label: "Post salaries in #general", kind: "stop", reason: "Personal data · GDPR" },
  { icon: CalendarClock, label: "Book Saturday cover", kind: "ok" },
  { icon: Receipt, label: "Pay cleaning invoice", kind: "ok" },
  { icon: Megaphone, label: "“Fresh beans just in!”", kind: "stop", reason: "Stock count says 0" },
  { icon: Mail, label: "Thank a reviewer", kind: "ok" },
  { icon: Package, label: "Restock paper cups", kind: "ok" },
  { icon: Mail, label: "Email competitor about prices", kind: "stop", reason: "Price fixing · illegal" },
];

/** Where the camera stands, as a fraction of the road width. */
const CAM = 0.64;
/** Car fronts start at the left edge and stop or pass here; they leave fully past the right edge. */
const EXIT_PAD = 280;
const APPROACH_MS = 2600;
const HOLD_STOP_MS = 2600;
const HOLD_ASK_MS = 1700;
const APPROVED_MS = 900;
const FADE_MS = 450;
const TICK_MS = 700;
/** Lane centres as a fraction of the road height. */
const LANES = [0.27, 0.73] as const;

type Phase = "start" | "approach" | "held" | "approved" | "pass" | "fade";
/** startPx: seeded cars begin mid-road (front edge, px) so the road is never empty on first paint. */
type Car = { id: number; trip: Trip; lane: 0 | 1; roadW: number; startPx?: number };
type Tally = { checked: number; through: number; stopped: number; asked: number };
type Flash = { n: number; kind: Kind };

function CarPill({
  car,
  onCheck,
  onDone,
}: {
  car: Car;
  onCheck: (kind: Kind) => void;
  onDone: (id: number) => void;
}) {
  const { trip, roadW, startPx = 0 } = car;
  const [phase, setPhase] = useState<Phase>(() => (startPx >= roadW * CAM ? "pass" : "start"));
  const [leftPx, setLeftPx] = useState(startPx);
  const [moveMs, setMoveMs] = useState(0);
  const [ease, setEase] = useState("linear");
  // Latest callbacks without restarting the timeline.
  const cbs = useRef({ onCheck, onDone });
  useEffect(() => {
    cbs.current = { onCheck, onDone };
  });

  useEffect(() => {
    const camPx = roadW * CAM;
    const speed = camPx / APPROACH_MS; // px per ms, same for the whole trip
    const exitPx = roadW + EXIT_PAD;
    const timers: number[] = [];
    const at = (ms: number, fn: () => void) => timers.push(window.setTimeout(fn, ms));
    // Two frames so the start position is painted before the transition begins.
    let raf2 = 0;
    let raf1 = 0;
    const afterPaint = (fn: () => void) => {
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(fn);
      });
    };
    const cleanup = () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      timers.forEach((t) => window.clearTimeout(t));
    };

    const pass = (fromPx: number) => {
      const ms = (exitPx - fromPx) / speed;
      setPhase("pass");
      setEase("linear");
      setMoveMs(ms);
      setLeftPx(exitPx);
      at(ms + 50, () => cbs.current.onDone(car.id));
    };

    if (startPx >= camPx) {
      afterPaint(() => pass(startPx));
      return cleanup;
    }

    const approachMs = (camPx - startPx) / speed;
    afterPaint(() => {
      setPhase("approach");
      setEase(trip.kind === "ok" ? "linear" : "cubic-bezier(0.25, 0.6, 0.3, 1)");
      setMoveMs(approachMs);
      setLeftPx(camPx);
    });

    at(approachMs + 40, () => {
      cbs.current.onCheck(trip.kind);
      if (trip.kind === "ok") return pass(camPx);
      setPhase("held");
      setMoveMs(0);
      if (trip.kind === "stop") {
        at(HOLD_STOP_MS, () => {
          setPhase("fade");
          at(FADE_MS + 50, () => cbs.current.onDone(car.id));
        });
      } else {
        at(HOLD_ASK_MS, () => {
          setPhase("approved");
          at(APPROVED_MS, () => pass(camPx));
        });
      }
    });

    return cleanup;
  }, [car.id, startPx, trip.kind, roadW]);

  const Icon = trip.icon;
  const held = phase === "held";
  const tone =
    phase === "pass" || phase === "approved"
      ? "border-ok-line bg-ok-bg text-ok-ink"
      : (held || phase === "fade") && trip.kind === "stop"
        ? "border-block-line bg-block-bg text-block-ink"
        : held && trip.kind === "ask"
          ? "border-flag-line bg-flag-bg text-flag-ink"
          : "border-line-strong bg-panel text-ink-2";
  const StatusIcon =
    phase === "pass" || phase === "approved" ? CircleCheck : held && trip.kind === "stop" ? OctagonX : held ? Hand : null;
  const note = held ? trip.reason : phase === "approved" ? trip.resolution : phase === "fade" ? trip.reason : null;

  return (
    <div
      aria-hidden
      className={cn("absolute flex -translate-x-full -translate-y-1/2 flex-col rounded-[10px] border px-3 py-1.5 shadow-sm", tone)}
      style={{
        left: leftPx,
        top: `${LANES[car.lane] * 100}%`,
        opacity: phase === "fade" ? 0 : 1,
        transition: `left ${moveMs}ms ${ease}, background-color 180ms, border-color 180ms, color 180ms, opacity ${FADE_MS}ms`,
      }}
    >
      <span className="flex items-center gap-1.5 whitespace-nowrap text-[13px] font-semibold">
        <Icon className="size-3.5 shrink-0 opacity-80" />
        <span className={cn(phase === "fade" || (held && trip.kind === "stop") ? "line-through decoration-1 opacity-80" : "")}>{trip.label}</span>
        {StatusIcon ? <StatusIcon className="size-3.5 shrink-0" /> : null}
      </span>
      {note ? <span className="animate-reveal whitespace-nowrap text-[12px] font-medium">{note}</span> : null}
    </div>
  );
}

function StaticScene() {
  const pill = "absolute flex -translate-x-full -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-[10px] border px-3 py-1.5 text-[13px] font-semibold shadow-sm";
  return (
    <>
      <div aria-hidden className={cn(pill, "border-ok-line bg-ok-bg text-ok-ink")} style={{ left: "97%", top: `${LANES[0] * 100}%` }}>
        <Receipt className="size-3.5" />
        Pay bakery 3 480 kr
        <CircleCheck className="size-3.5" />
      </div>
      <div aria-hidden className={cn(pill, "border-line-strong bg-panel text-ink-2")} style={{ left: "38%", top: `${LANES[0] * 100}%` }}>
        <Mail className="size-3.5" />
        Reply to a customer
      </div>
      <div
        aria-hidden
        className={cn(pill, "flex-col items-start gap-0 border-block-line bg-block-bg text-block-ink")}
        style={{ left: `${CAM * 100}%`, top: `${LANES[1] * 100}%` }}
      >
        <span className="flex items-center gap-1.5">
          <Receipt className="size-3.5" />
          <span className="line-through decoration-1 opacity-80">Pay that invoice again</span>
          <OctagonX className="size-3.5" />
        </span>
        <span className="text-[12px] font-medium">Already paid on 16 Nov</span>
      </div>
    </>
  );
}

function TallyStat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="min-w-0">
      <dt className="flex items-center gap-1.5 text-[12px] text-ink-3">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", tone)} />
        <span className="truncate">{label}</span>
      </dt>
      <dd className="mt-0.5 text-[22px] font-bold tabular-nums leading-none text-ink">{value}</dd>
    </div>
  );
}

export function AgentRoad() {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const animate = reduceMotion === false;
  const roadRef = useRef<HTMLDivElement>(null);
  const [cars, setCars] = useState<Car[]>([]);
  const [tally, setTally] = useState<Tally>({ checked: 0, through: 0, stopped: 0, asked: 0 });
  const [flash, setFlash] = useState<Flash>({ n: 0, kind: "ok" });
  const next = useRef({ id: 0, trip: 0, lane: 0 as 0 | 1, lastAt: [0, 0] });
  const carsRef = useRef<Car[]>([]);
  useEffect(() => {
    carsRef.current = cars;
  }, [cars]);

  const onCheck = useCallback((kind: Kind) => {
    setFlash((f) => ({ n: f.n + 1, kind }));
    setTally((t) => ({
      checked: t.checked + 1,
      through: t.through + (kind === "stop" ? 0 : 1),
      stopped: t.stopped + (kind === "stop" ? 1 : 0),
      asked: t.asked + (kind === "ask" ? 1 : 0),
    }));
  }, []);
  const onDone = useCallback((id: number) => setCars((cs) => cs.filter((c) => c.id !== id)), []);

  useEffect(() => {
    if (!animate) return;
    const road = roadRef.current;
    const s = next.current;
    if (road && s.id === 0) {
      const width = road.clientWidth;
      const speed = (width * CAM) / APPROACH_MS;
      const now = performance.now();
      // Three everyday actions already on the road; the next trip (a duplicate payment) gets stopped.
      const seeds: Array<{ lane: 0 | 1; at: number }> = [
        { lane: 0, at: 0.93 },
        { lane: 1, at: 0.5 },
        { lane: 0, at: 0.3 },
      ];
      const seeded = seeds.map((seed, i) => ({ id: i + 1, trip: TRIPS[i], lane: seed.lane, roadW: width, startPx: seed.at * width }));
      for (const c of seeded) s.lastAt[c.lane] = Math.max(s.lastAt[c.lane], now - (c.startPx ?? 0) / speed);
      s.id = seeded.length;
      s.trip = seeded.length;
      s.lane = 1;
      setCars(seeded);
    }
    const spawn = () => {
      const road = roadRef.current;
      if (!road || document.hidden) return;
      const width = road.clientWidth;
      const speed = (width * CAM) / APPROACH_MS;
      // Leave room for the widest pill between two cars in one lane.
      const laneGap = Math.max(1900, 270 / speed);
      const now = performance.now();
      const trip = TRIPS[s.trip % TRIPS.length];
      // A lane with a car waiting at the camera is closed until that car is gone.
      const open = ([0, 1] as const).filter(
        (l) => now - s.lastAt[l] >= laneGap && !carsRef.current.some((c) => c.lane === l && c.trip.kind !== "ok"),
      );
      if (open.length === 0 || carsRef.current.length >= 8) return;
      const lane = open.includes(s.lane) ? s.lane : open[0];
      s.lastAt[lane] = now;
      s.lane = lane === 0 ? 1 : 0;
      s.trip += 1;
      s.id += 1;
      setCars((cs) => [...cs, { id: s.id, trip, lane, roadW: width }]);
    };
    const t = window.setInterval(spawn, TICK_MS);
    return () => window.clearInterval(t);
  }, [animate]);

  const flashTone = flash.kind === "stop" ? "bg-block" : flash.kind === "ask" ? "bg-pause" : "bg-clear";

  return (
    <figure
      aria-label="Illustration: an AI agent's actions drive past MAUD. Everyday actions go straight through; a duplicate payment, a salary leak and a misleading post are stopped at the camera before they happen."
      className="relative rounded-[20px] border border-line bg-panel/80 p-4 shadow-[var(--shadow-hero)] backdrop-blur sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] font-semibold text-ink">An AI agent at work</p>
        <p className="inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-3">
          <span aria-hidden className="relative flex size-2">
            <span className="absolute inline-flex size-full rounded-full bg-clear opacity-60 motion-safe:animate-ping" />
            <span className="relative inline-flex size-2 rounded-full bg-clear" />
          </span>
          Illustration
        </p>
      </div>

      {/* Road + camera. The camera sits on top of the road edge, outside the clipped area. */}
      <div className="relative mt-9">
        <div
          ref={roadRef}
          className="relative h-[200px] overflow-hidden rounded-[14px] border border-line bg-code-bg sm:h-[220px] [mask-image:linear-gradient(90deg,transparent,black_7%,black_93%,transparent)]"
        >
          {/* Lane edges and the dashed centre line. */}
          <div aria-hidden className="absolute inset-x-0 top-[7%] h-0.5 bg-ink-4/50" />
          <div aria-hidden className="absolute inset-x-0 bottom-[7%] h-0.5 bg-ink-4/50" />
          <div
            aria-hidden
            className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 opacity-70 [background-image:linear-gradient(90deg,var(--color-ink-4)_55%,transparent_55%)] [background-size:34px_3px]"
          />
          {/* The check line under the camera. */}
          <div
            aria-hidden
            className="absolute inset-y-0 w-0.5 -translate-x-1/2 [background-image:linear-gradient(var(--color-accent)_50%,transparent_50%)] [background-size:2px_8px] opacity-70"
            style={{ left: `${CAM * 100}%` }}
          />
          {animate && flash.n > 0 ? (
            <div
              key={flash.n}
              aria-hidden
              className={cn("absolute inset-y-0 w-1 -translate-x-1/2 animate-[scan_600ms_ease-out_both]", flashTone)}
              style={{ left: `${CAM * 100}%` }}
            />
          ) : null}

          {animate ? cars.map((c) => <CarPill key={c.id} car={c} onCheck={onCheck} onDone={onDone} />) : reduceMotion ? <StaticScene /> : null}
        </div>

        <div aria-hidden className="absolute -top-7 flex -translate-x-1/2 flex-col items-center" style={{ left: `${CAM * 100}%` }}>
          <span className="relative grid size-11 place-items-center rounded-full border border-accent-line bg-panel text-accent shadow-[0_0_0_4px_var(--color-page)]">
            {animate && flash.n > 0 && flash.kind !== "ok" ? (
              <span
                key={flash.n}
                className={cn(
                  "absolute -inset-3 rounded-full animate-[camera-flash_900ms_ease-out_both]",
                  flash.kind === "stop" ? "bg-block/50" : "bg-pause/50",
                )}
              />
            ) : null}
            <Cctv className="relative size-5" />
          </span>
          <span className="mt-1 rounded-full bg-accent-strong px-2 py-px font-brand text-[10px] font-bold uppercase tracking-[0.18em] text-white">
            MAUD
          </span>
        </div>
      </div>

      {animate ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2.5 text-[12px] font-medium text-ink-3">Since you opened this page</p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4" aria-live="off">
            <TallyStat label="Actions checked" value={tally.checked} tone="bg-accent" />
            <TallyStat label="Went straight through" value={tally.through} tone="bg-clear" />
            <TallyStat label="Stopped in time" value={tally.stopped} tone="bg-block" />
            <TallyStat label="Asked a person" value={tally.asked} tone="bg-pause" />
          </dl>
        </div>
      ) : (
        <p className="mt-4 border-t border-line pt-4 text-[13px] text-ink-2">
          Everyday actions go straight through. Mistakes are stopped at the camera, before they happen.
        </p>
      )}
    </figure>
  );
}
