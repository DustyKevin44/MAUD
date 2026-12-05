import type { Metadata } from "next";
import { Suspense } from "react";
import { loadHandbook } from "@/lib/data-loader";
import { TechnicalSkeleton, TechnicalView } from "@/components/technical/TechnicalView";

export const metadata: Metadata = {
  title: "How it works",
  description: "The auditors, the rules they enforce, the audit log, the evaluation, simulation runs and how to connect an agent.",
};

/** Server component: reads the company handbook from disk (as the original page did) for the Connect tab. */
export default function TechnicalPage() {
  let handbook: string;
  try {
    handbook = loadHandbook();
  } catch {
    handbook = "# Andon Café Stockholm — Company Handbook\n\n_data/company-handbook.md could not be read on the server._\n";
  }
  // TechnicalView reads ?tab= (useSearchParams), so it renders inside Suspense.
  return (
    <Suspense fallback={<TechnicalSkeleton />}>
      <TechnicalView initialHandbook={handbook} />
    </Suspense>
  );
}
