import { anthropic } from "@ai-sdk/anthropic";
import { generateText, Output } from "ai";
import { z } from "zod";
import { SUGGESTIONS_CONFIG } from "./config";
import { modelFor } from "./models";
import { NO_TRACE, trackCall, type TraceContext } from "./usage-log";
import { executionNote } from "./execution";
import { SUGGEST_FOLLOW_UPS_SYSTEM_PROMPT } from "./prompts";
import type { ChatMessage } from "./types";

const schema = z.object({
  suggestions: z.array(z.string()).describe("Up to 3 short follow-up questions, or empty"),
});

// Recent conversation as text, including result cards so suggestions can reuse their data.
function transcript(messages: ChatMessage[]): string {
  return messages
    .slice(-6)
    .map((m) => {
      const text = m.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n");
      const cards = m.parts.flatMap((p) =>
        p.type === "data-onchain" ? [`[Result card: ${JSON.stringify(p.data)}]`] : p.type === "data-execution" ? [executionNote(p.data)] : [],
      );
      return `${m.role === "user" ? "User" : "Assistant"}: ${[...cards, text].filter(Boolean).join("\n")}`;
    })
    .join("\n\n");
}

export async function suggestFollowUps(messages: ChatMessage[], onUsage?: (tokens: number) => void, trace: TraceContext = NO_TRACE): Promise<string[]> {
  const model = modelFor("suggest");
  const { output, usage } = await trackCall({ kind: "suggest", model, trace }, () =>
    generateText({
      model: anthropic(model),
      ...SUGGESTIONS_CONFIG,
      reasoning: "low", // keep this side call fast
      output: Output.object({ schema }),
      system: SUGGEST_FOLLOW_UPS_SYSTEM_PROMPT,
      prompt: transcript(messages),
    }),
  );
  onUsage?.(usage.totalTokens ?? 0);
  return output.suggestions
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);
}
