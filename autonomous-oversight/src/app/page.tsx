import { Dashboard } from "@/components/Dashboard";
import { loadHandbook } from "@/lib/data-loader";

/**
 * Server component: reads the company handbook from disk (prerender-safe sync I/O)
 * and hands it to the client dashboard, which fetches /api/dashboard on mount.
 */
export default function Home() {
  let handbook: string;
  try {
    handbook = loadHandbook();
  } catch {
    handbook = "# Andon Café Stockholm — Company Handbook\n\n_data/company-handbook.md could not be read on the server._\n";
  }
  return <Dashboard initialHandbook={handbook} />;
}
