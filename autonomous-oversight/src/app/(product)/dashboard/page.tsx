import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardSkeleton, DashboardView } from "@/components/dashboard/DashboardView";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "What your AI agents did, what the auditors stopped or held, and what needs a person.",
};

// DashboardView reads ?alert= and ?day= (useSearchParams), so it renders inside Suspense.
export default function DashboardPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardView />
    </Suspense>
  );
}
