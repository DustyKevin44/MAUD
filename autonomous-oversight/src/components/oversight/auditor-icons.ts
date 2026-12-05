import { BookOpen, Landmark, Scale, type LucideIcon } from "lucide-react";
import type { FastAuditorId } from "@/types/verdict";

/** One icon per gate auditor, used wherever an auditor is named. */
export const AUDITOR_ICON: Record<FastAuditorId, LucideIcon> = {
  handbook: BookOpen,
  legal: Scale,
  "eu-ai-act": Landmark,
};
