import { anthropic } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { MODEL_ID, TITLE_CONFIG } from "./config";
import { TITLE_SYSTEM_PROMPT } from "./prompts";

export async function generateTitle(firstMessage: string): Promise<string | null> {
  const { text } = await generateText({
    model: anthropic(MODEL_ID),
    ...TITLE_CONFIG,
    reasoning: "low", // keep this side call fast
    system: TITLE_SYSTEM_PROMPT,
    prompt: firstMessage.slice(0, 1000),
  });
  const title = text
    .trim()
    .replace(/^["'“”‘’`]+|["'“”‘’`.]+$/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 60);
  return title || null;
}
