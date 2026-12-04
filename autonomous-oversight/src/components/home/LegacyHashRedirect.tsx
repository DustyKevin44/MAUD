"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Old single-page links (/#live, /#timeline, /#sim, /#eval, /#connect) keep working after the split into pages. */
const LEGACY: Record<string, string> = {
  live: "/demo",
  timeline: "/dashboard",
  sim: "/technical?tab=simulation",
  eval: "/technical?tab=evaluation",
  connect: "/technical?tab=connect",
};

export function LegacyHashRedirect() {
  const router = useRouter();
  useEffect(() => {
    const target = LEGACY[window.location.hash.slice(1)];
    if (target) router.replace(target);
  }, [router]);
  return null;
}
