import type { Metadata } from "next";
import { DemoView } from "@/components/demo/DemoView";

export const metadata: Metadata = {
  title: "Demo",
  description: "Send an AI agent's action through three independent auditors and watch them decide, live.",
};

export default function DemoPage() {
  return <DemoView />;
}
