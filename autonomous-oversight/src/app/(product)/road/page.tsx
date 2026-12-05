import type { Metadata } from "next";
import { RoadView } from "@/components/road/RoadView";

export const metadata: Metadata = {
  title: "Road view",
  description: "Your AI agents' actions as traffic: three judges check each one at the checkpoint before it happens.",
};

/** The team layer's road view: the Overview's "Play events" run, drawn as cars past the three auditors. */
export default function RoadPage() {
  return <RoadView />;
}
