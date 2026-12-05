import { ArrowRight, LayoutDashboard } from "lucide-react";
import { TopNav } from "@/components/nav/TopNav";
import { ButtonLink } from "@/components/ui/Button";
import { DashboardDataProvider } from "@/components/shared/DashboardDataProvider";
import { GateDiagram } from "@/components/home/GateDiagram";
import { HomeProof } from "@/components/home/HomeProof";
import { HowItWorks } from "@/components/home/HowItWorks";
import { LegacyHashRedirect } from "@/components/home/LegacyHashRedirect";

/** Home: the product for any company. The example company only appears on /demo. Old /#tab links redirect. */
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
          className="relative mx-auto grid w-full max-w-[1440px] items-center gap-12 px-4 pb-16 pt-14 sm:px-6 sm:pt-20 lg:min-h-[calc(100dvh-4rem)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16 lg:py-16"
        >
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-line-strong bg-panel/70 px-3 py-1 text-[13px] font-medium text-ink-2">
              <span aria-hidden className="size-1.5 rounded-full bg-clear" />
              Oversight for AI agents
            </p>
            <h1 id="home-title" className="mt-6 text-[42px] font-bold leading-[1.02] tracking-[-0.035em] text-ink sm:text-[64px] xl:text-[76px]">
              Let AI do the work.
              <span className="block bg-gradient-to-r from-accent to-detect bg-clip-text text-transparent">Keep the final say.</span>
            </h1>
            <p className="mt-6 max-w-xl text-[17px] leading-relaxed text-ink-2 sm:text-[19px]">
              Oversight checks every action your AI agents take against your company rules and the law, before it happens. You only step
              in when it matters.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3">
              <ButtonLink href="/demo" variant="primary" size="lg" iconRight={ArrowRight} className="px-6">
                Watch the demo
              </ButtonLink>
              <ButtonLink href="/dashboard" variant="ghost" size="lg" icon={LayoutDashboard}>
                Open the dashboard
              </ButtonLink>
            </div>
          </div>
          <GateDiagram />
        </section>

        <div className="relative mx-auto flex w-full max-w-[1440px] flex-col gap-20 px-4 pb-24 sm:px-6">
          <HowItWorks />
          <HomeProof />

          <section
            aria-labelledby="cta-title"
            className="relative overflow-hidden rounded-[20px] border border-accent-line bg-accent-wash px-6 py-10 text-center sm:px-10 sm:py-14"
          >
            <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(36rem_14rem_at_50%_0%,rgb(110_168_254/0.18),transparent_70%)]" />
            <div className="relative">
              <h2 id="cta-title" className="text-[26px] font-bold leading-tight tracking-tight text-ink sm:text-[34px]">
                See it stop a real rule break
              </h2>
              <p className="mx-auto mt-2 max-w-xl text-[16px] text-ink-2">
                Pick something for an AI agent to try, and watch the three auditors decide in seconds.
              </p>
              <ButtonLink href="/demo" variant="primary" size="lg" iconRight={ArrowRight} className="mt-6 px-6">
                Try the demo
              </ButtonLink>
            </div>
          </section>
        </div>
      </main>
    </DashboardDataProvider>
  );
}
