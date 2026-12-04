/**
 * GET /api/dashboard -> DashboardData (generated files, or the mock fixture as fallback).
 * Owner: slow-path-eval-engineer.
 */
import { connection } from "next/server";
import { loadDashboardData } from "@/lib/data-loader";
import { loadSimRunEvals } from "@/lib/eval/sim-eval";

export async function GET(): Promise<Response> {
  // Reads files on every request — opt out of build-time prerendering (cacheComponents is on).
  await connection();
  const data = loadDashboardData();
  if (data.source !== "generated") {
    return Response.json({ ...data, simRuns: [] });
  }
  const simRuns = loadSimRunEvals(data.workspace);
  return Response.json({
    ...data,
    simRun: simRuns[0]?.summary ?? data.simRun ?? null,
    simRuns,
  });
}
