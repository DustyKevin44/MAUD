/**
 * GET /api/dashboard -> DashboardData (generated files, or the mock fixture as fallback).
 * Owner: slow-path-eval-engineer.
 */
import { connection } from "next/server";
import { loadDashboardData } from "@/lib/data-loader";

export async function GET(): Promise<Response> {
  // Reads files on every request — opt out of build-time prerendering (cacheComponents is on).
  await connection();
  return Response.json(loadDashboardData());
}
