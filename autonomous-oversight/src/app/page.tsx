import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { TopNav } from "@/components/nav/TopNav";
import { ButtonLink } from "@/components/ui/Button";
import { DashboardDataProvider } from "@/components/shared/DashboardDataProvider";
import { AgentRoad } from "@/components/home/AgentRoad";
import { DashboardLink } from "@/components/home/DashboardLink";
import { DayInTheLife } from "@/components/home/DayInTheLife";
import { ForBuilders } from "@/components/home/ForBuilders";
import { HomeProof } from "@/components/home/HomeProof";
import { HowItWorks } from "@/components/home/HowItWorks";
import { LegacyHashRedirect } from "@/components/home/LegacyHashRedirect";
import { RoadRules } from "@/components/home/RoadRules";

const HERO_POINTS = ["Works with the agents you already have", "No change to anyone’s workflow", "Swedish law, GDPR and EU AI Act built in"];

/**
 * Home: the pitch. The speed camera for AI agents (hero), a café's day without and with MAUD, the road analogy,
 * how it fits in, why agent builders sell more with it, then the test results. Old /#tab links redirect.
 */
export default function Home() {
  return (
    <DashboardDataProvider>
      <LegacyHashRedirect />
      <TopNav />
      <main id="main" className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[60rem] bg-[radial-gradient(60rem_30rem_at_15%_-10%,rgb(110_168_254/0.18),transparent_65%),radial-gradient(40rem_24rem_at_100%_30%,rgb(155_138_251/0.10),transparent_70%)]"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[56rem] opacity-[0.35] [background-image:linear-gradient(var(--color-line)_1px,transparent_1px),linear-gradient(90deg,var(--color-line)_1px,transparent_1px)] [background-size:48px_48px] [mask-image:radial-gradient(ellipse_at_30%_20%,black,transparent_70%)]"
        />

        <section
          aria-labelledby="home-title"
          className="relative mx-auto grid w-full max-w-[1440px] items-center gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:min-h-[calc(100dvh-4.5rem)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-14 lg:py-16"
        >
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-panel/70 px-3 py-1 text-[13px] font-medium text-ink-2">
              <span aria-hidden className="size-1.5 rounded-full bg-clear" />
              For companies that build and sell AI agents
            </p>
            <h1 id="home-title" className="mt-6 text-[42px] font-bold leading-[1.02] tracking-[-0.035em] text-ink sm:text-[64px] xl:text-[76px]">
              The speed camera
              <span className="block bg-gradient-to-r from-accent to-detect bg-clip-text text-transparent">for AI agents.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-2 sm:text-[19px]">
              AI agents now pay invoices, book staff and talk to customers all day long, and nobody checks them. MAUD checks every
              action against the company’s rules and the law <strong className="font-semibold text-ink">before it happens</strong>.
              Good work goes straight through. Mistakes get stopped in time.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <ButtonLink href="#day" variant="primary" size="lg" iconRight={ArrowDown} className="px-6">
                See a day without it
              </ButtonLink>
              <ButtonLink href="/demo" variant="secondary" size="lg" iconRight={ArrowRight}>
                Try the live demo
              </ButtonLink>
            </div>
            <ul className="mt-8 flex flex-col gap-2 text-[14px] text-ink-2 sm:flex-row sm:flex-wrap sm:gap-x-5">
              {HERO_POINTS.map((p) => (
                <li key={p} className="inline-flex items-center gap-1.5">
                  <Check aria-hidden className="size-4 shrink-0 text-clear" />
                  {p}
                </li>
              ))}
            </ul>
          </div>
          <AgentRoad />
        </section>

        <div className="relative mx-auto flex w-full max-w-[1440px] flex-col gap-24 px-4 pb-24 sm:gap-28 sm:px-6">
          <DayInTheLife />
          <RoadRules />
          <HowItWorks />
          <ForBuilders />
          <HomeProof />

          <section
            aria-labelledby="cta-title"
            className="relative overflow-hidden rounded-[20px] border border-accent-line bg-accent-wash px-6 py-10 text-center sm:px-10 sm:py-14"
          >
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(36rem_14rem_at_50%_0%,rgb(110_168_254/0.18),transparent_70%)]" />
            <div className="relative">
              <h2 id="cta-title" className="text-balance text-[28px] font-bold leading-tight tracking-tight text-ink sm:text-[38px]">
                Watch the camera flash
              </h2>
              <p className="mx-auto mt-2 max-w-xl text-[16px] text-ink-2 sm:text-[17px]">
                Pick something for an AI agent to try, like paying an invoice twice, and watch MAUD decide in seconds.
              </p>
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <ButtonLink href="/demo" variant="primary" size="lg" iconRight={ArrowRight} className="px-6">
                  Try the live demo
                </ButtonLink>
                <DashboardLink />
              </div>
            </div>
          </section>
        </div>
      </main>
    </DashboardDataProvider>
  );
}
