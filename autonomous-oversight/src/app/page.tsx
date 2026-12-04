import { ArrowRight } from "lucide-react";
import { TopNav } from "@/components/nav/TopNav";
import { ButtonLink } from "@/components/ui/Button";
import { GateDiagram } from "@/components/home/GateDiagram";
import { LegacyHashRedirect } from "@/components/home/LegacyHashRedirect";

/** Home: the pitch and one way in. Old /#tab links are redirected to their new pages. */
export default function Home() {
  return (
    <>
      <LegacyHashRedirect />
      <TopNav />
      <main id="main" className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_30rem_at_15%_-10%,rgb(110_168_254/0.18),transparent_65%),radial-gradient(40rem_24rem_at_100%_30%,rgb(155_138_251/0.10),transparent_70%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-[0.35] [background-image:linear-gradient(var(--color-line)_1px,transparent_1px),linear-gradient(90deg,var(--color-line)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_30%_20%,black,transparent_70%)]"
        />
        <section
          aria-labelledby="home-title"
          className="relative mx-auto grid w-full max-w-[1440px] items-center gap-12 px-4 pb-20 pt-14 sm:px-6 sm:pt-20 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16 lg:py-16"
        >
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-panel/70 px-3 py-1 text-[13px] font-medium text-ink-2">
              <span aria-hidden className="size-1.5 rounded-full bg-clear" />
              Oversight for autonomous AI agents
            </p>
            <h1 id="home-title" className="mt-6 text-[40px] font-bold leading-[1.02] tracking-[-0.035em] text-ink sm:text-[64px] xl:text-[76px]">
              An AI runs this café.
              <span className="block bg-gradient-to-r from-accent to-detect bg-clip-text text-transparent">Three auditors check every move.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-2 sm:text-[19px]">
              Before any action runs, independent auditors for the company handbook, Swedish law and the EU AI Act decide whether it may.
              A review panel reads the days after. You only see what needs a human.
            </p>
            <div className="mt-9">
              <ButtonLink href="/demo" variant="primary" size="lg" iconRight={ArrowRight} className="px-6">
                Watch it live
              </ButtonLink>
            </div>
          </div>
          <GateDiagram />
        </section>
      </main>
    </>
  );
}
