import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { TITLE_CONFIG } from "./config";
import { modelFor } from "./models";
import { NO_TRACE, trackCall, type TraceContext } from "./usage-log";
import { TITLE_SYSTEM_PROMPT } from "./prompts";

export async function generateTitle(firstMessage: string, onUsage?: (tokens: number) => void, trace: TraceContext = NO_TRACE): Promise<string | null> {
  const model = modelFor("title");
  const { text, usage } = await trackCall({ kind: "title", model, trace }, () =>
    generateText({
      model: anthropic(model),
      ...TITLE_CONFIG,
      reasoning: "low", // keep this side call fast
      system: TITLE_SYSTEM_PROMPT,
      prompt: firstMessage.slice(0, 1000),
    }),
  );
  onUsage?.(usage.totalTokens ?? 0);
  const title = text
    .trim()
    .replace(/^["'“”‘’`]+|["'“”‘’`.]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 60);
  return title || null;
}
