// Plays the fixed demo conversation through the real route handlers and logs every model call
// to reports/usage.jsonl. Makes real model calls (costs money): needs --yes.
//
//   yarn scenario --yes
import { mkdir, rm } from "node:fs/promises";
import type { ChatMessage } from "../lib/types";
import { spendGuard } from "./lib/guard";
import { SCENARIO_ID, SCENARIO_TURNS, scenarioCalls } from "./lib/scenario";
import { parseUiStream } from "./lib/stream";

const LOG = "reports/usage.jsonl";

async function main() {
  const guard = spendGuard(process.argv.slice(2), `The demo conversation (${SCENARIO_TURNS.length} turns)`, scenarioCalls());
  console.log(guard.message);
  if (!guard.proceed) return;
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is required (set it in .env.local).");

  // Measure the model, not the free-tier limiter; start from a fresh log.
  process.env.USAGE_LIMITS = "off";
  process.env.USAGE_LOG = LOG;
  await mkdir("reports", { recursive: true });
  await rm(LOG, { force: true });

  const [{ POST: chat }, { POST: suggestions }, { POST: title }] = await Promise.all([
    import("../app/api/chat/route"),
    import("../app/api/suggestions/route"),
    import("../app/api/title/route"),
  ]);
  const post = (path: string, body: unknown) =>
    new Request(`http://localhost${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  const messages: ChatMessage[] = [];
  for (const [i, text] of SCENARIO_TURNS.entries()) {
    messages.push({ id: `u${i + 1}`, role: "user", parts: [{ type: "text", text }] });
    const res = await chat(post("/api/chat", { id: SCENARIO_ID, messages }));
    if (!res.ok) throw new Error(`Turn ${i + 1} failed: ${res.status}`);
    messages.push(parseUiStream(await res.text(), `a${i + 1}`));
    await suggestions(post("/api/suggestions", { conversationId: SCENARIO_ID, messages: messages.slice(-6) }));
    if (i === 0) await title(post("/api/title", { text, conversationId: SCENARIO_ID, messageId: "u1" }));
    console.log(`Turn ${i + 1}/${SCENARIO_TURNS.length} done`);
  }
  console.log(`Wrote ${LOG}. Run \`yarn report\` to update the README.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
