import type { Metadata } from "next";
import { Suspense } from "react";
import { TeamOverview, TeamOverviewSkeleton } from "@/components/overview/TeamOverview";

export const metadata: Metadata = {
  title: "Overview",
  description: "Tasks your AI agents did: how many were reviewed, passed, blocked or escalated, and which ones need a person.",
};

/** The team layer (HR, marketing, ...). Reads ?team= and ?alert= (useSearchParams), so it renders inside Suspense. */
export default function OverviewPage() {
  return (
    <Suspense fallback={<TeamOverviewSkeleton />}>
      <TeamOverview />
    </Suspense>
  );
}
