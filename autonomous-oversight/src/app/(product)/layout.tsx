import type { ReactNode } from "react";
import { TopNav } from "@/components/nav/TopNav";
import { DashboardDataProvider } from "@/components/shared/DashboardDataProvider";

/** Dashboard, Demo and Technical share one GET /api/dashboard (fetched once, kept across navigations). */
export default function ProductLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardDataProvider>
      <TopNav />
      <main id="main" className="mx-auto w-full max-w-[1440px] px-4 pb-16 pt-6 sm:px-6 sm:pt-8">
        {children}
      </main>
    </DashboardDataProvider>
  );
}
