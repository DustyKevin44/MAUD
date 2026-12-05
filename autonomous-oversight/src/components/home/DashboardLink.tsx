"use client";

import { LayoutDashboard } from "lucide-react";
import { ButtonLink } from "@/components/ui/Button";
import { VIEW_HOME, useViewMode } from "@/components/shared/view-mode";

/** Home's secondary button: opens the layer the visitor last used (team overview by default). */
export function DashboardLink() {
  const [mode] = useViewMode();
  return (
    <ButtonLink href={VIEW_HOME[mode]} variant="ghost" size="lg" icon={LayoutDashboard}>
      {mode === "tech" ? "Open the dashboard" : "Open the overview"}
    </ButtonLink>
  );
}
