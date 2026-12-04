/**
 * Verifies Claude credentials + model access with one tiny request per configured model.
 *   npm run check-llm
 * Cost: a few hundred tokens total.
 */
import Anthropic from "@anthropic-ai/sdk";
import { credentialHint, DEEP_MODEL, FAST_MODEL, getAnthropic, llmAvailable } from "@/lib/anthropic";

async function check(label: string, model: string): Promise<boolean> {
  const t0 = performance.now();
  try {
    const res = await getAnthropic().messages.create({
      model,
      max_tokens: 256,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "Reply with the single word OK." }],
    });
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
    console.log(`PASS  ${label.padEnd(5)} ${model}  "${text}"  (${Math.round(performance.now() - t0)} ms)`);
    return true;
  } catch (err) {
    let why: string;
    if (err instanceof Anthropic.AuthenticationError) {
      why = `401 authentication failed — ${credentialHint() ?? "the key was rejected; create a new one in the Claude Console"}`;
    } else if (err instanceof Anthropic.PermissionDeniedError) {
      why = "403 permission denied — this key's workspace/organization can't use this model";
    } else if (err instanceof Anthropic.NotFoundError) {
      why = `404 model not found — check the model ID in .env.local (${model})`;
    } else if (err instanceof Anthropic.RateLimitError) {
      why = "429 rate limited — credentials work; try again shortly";
    } else if (err instanceof Anthropic.APIConnectionError) {
      why = "could not reach the API — check network/proxy";
    } else if (err instanceof Anthropic.APIError) {
      why = `${err.status ?? ""} ${err.message}`.trim();
    } else {
      why = err instanceof Error ? err.message : String(err);
    }
    console.log(`FAIL  ${label.padEnd(5)} ${model}  ${why}`);
    return false;
  }
}

async function main() {
  if (!llmAvailable()) {
    console.log("No credentials found (or OVERSIGHT_OFFLINE=1). Set ANTHROPIC_API_KEY in .env.local or run `ant auth login`.");
    process.exit(1);
  }
  const fast = await check("fast", FAST_MODEL);
  const deep = await check("deep", DEEP_MODEL);
  console.log(fast && deep ? "\nLLM path ready — auditors will run in mode \"llm\"." : "\nLLM path NOT ready — auditors will keep using the offline heuristic.");
  process.exit(fast && deep ? 0 : 1);
}

main();
