/**
 * Simulation & Eval tab.
 *   GET  -> { run: SimRunSummary | null (current, else last saved), totalEvents }
 *   POST { action: "start", count, heuristic? } | { action: "stop" }
 */
import { connection } from "next/server";
import { existsSync, readFileSync } from "node:fs";
import { GENERATED_FILES, loadGeneratedWorkspace } from "@/lib/data-loader";
import { getSimRun, startSimRun, stopSimRun } from "@/lib/sim/sim-run";
import type { SimRunFile, SimRunSummary } from "@/types/sim";

function lastSaved(): SimRunSummary | null {
  try {
    if (!existsSync(/*turbopackIgnore: true*/ GENERATED_FILES.simRun)) return null;
    return (JSON.parse(readFileSync(/*turbopackIgnore: true*/ GENERATED_FILES.simRun, "utf8")) as SimRunFile).summary;
  } catch {
    return null;
  }
}

export async function GET(): Promise<Response> {
  await connection();
  return Response.json({ run: getSimRun() ?? lastSaved(), totalEvents: loadGeneratedWorkspace()?.events.length ?? 0 });
}

export async function POST(request: Request): Promise<Response> {
  let body: { action?: unknown; count?: unknown; heuristic?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (body.action === "stop") return Response.json({ run: stopSimRun() });
  if (body.action === "start") {
    const count = typeof body.count === "number" && Number.isFinite(body.count) ? body.count : NaN;
    if (!(count >= 1)) return Response.json({ error: "count must be a number ≥ 1" }, { status: 400 });
    try {
      return Response.json({ run: startSimRun(count, { heuristic: body.heuristic === true }) });
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : String(err) }, { status: 409 });
    }
  }
  return Response.json({ error: 'action must be "start" or "stop"' }, { status: 400 });
}
