import type { DashboardData } from "@/types/dashboard";

export interface DashboardLoadState {
  data: DashboardData | null;
  /** Set when the latest fetch failed (previous data, if any, is kept). */
  error: string | null;
  loading: boolean;
  refreshing: boolean;
}
