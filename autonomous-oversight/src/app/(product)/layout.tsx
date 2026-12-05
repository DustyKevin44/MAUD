import type { ReactNode } from "react";
import { TopNav } from "@/components/nav/TopNav";
import { DashboardDataProvider } from "@/components/shared/DashboardDataProvider";
import { PlayEventsProvider } from "@/components/shared/PlayEvents";

/**
 * Dashboard, Demo and Technical share one GET /api/dashboard (fetched once, kept across navigations).
 * The "Play events" run lives here too, so the Overview and the Road view show the same run.
 */
export default function ProductLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardDataProvider>
      <PlayEventsProvider>
        <TopNav />
        <main id="main" className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
          {children}
        </main>
      </PlayEventsProvider>
    </DashboardDataProvider>
  );
}
