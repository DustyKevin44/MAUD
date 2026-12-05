import type { Metadata } from "next";
import { Suspense } from "react";
import { loadHandbook } from "@/lib/data-loader";
import { DashboardSkeleton, DashboardView } from "@/components/dashboard/DashboardView";

export const metadata: Metadata = {
  title: "Dashboard",
  description: "What your AI agents did, what the auditors stopped or held, and what needs a person.",
};

// DashboardView reads ?alert= and ?day= (useSearchParams), so it renders inside Suspense.
export default function DashboardPage() {
  let handbook: string;
  try {
    handbook = loadHandbook();
  } catch {
    handbook = "# Andon Café Stockholm — Company Handbook\n\n_data/company-handbook.md could not be read on the server._\n";
  }
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <DashboardView initialHandbook={handbook} />
    </Suspense>
  );
}
