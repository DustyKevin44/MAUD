import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardSkeleton, DashboardView } from "@/components/dashboard/DashboardView";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "What the AI-run café's auditors stopped, paused or found, and what needs a person.",
};

// DashboardView reads ?alert= and ?day= (useSearchParams), so it renders inside Suspense.
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardView />
    </Suspense>
  );
}
