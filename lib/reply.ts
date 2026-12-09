import { anthropic } from "@ai-sdk/anthropic";
import { convertToModelMessages } from "ai";
import { chatConfig } from "./config";
import { executionNote } from "./execution";
import type { ExtractedIntent } from "./extract-intent";
import { buildChatSystemPrompt, type OnchainContext, type WalletInfo } from "./prompts";
import type { ChatMessage } from "./types";

// Thinking blocks are cryptographically bound to the system prompt they were created with,
// and ours changes every turn (extraction + on-chain context), so replaying them makes
// Anthropic reject the request. Nothing needs them. Transactions the user executed from cards
// become plain-text notes, so the model knows their hashes and outcomes in later turns.
export function replyHistory(messages: ChatMessage[]): ChatMessage[] {
  return messages.map((m) => ({
    ...m,
    parts: m.parts.flatMap((p) =>
      p.type === "reasoning" ? [] : p.type === "data-execution" ? [{ type: "text" as const, text: executionNote(p.data) }] : [p],
    ),
  }));
}

export type ReplyInput = {
  model: string;
  extraction?: ExtractedIntent;
  onchain?: OnchainContext;
  wallet?: WalletInfo;
  messages: ChatMessage[];
};

// Everything that defines a reply except how it is run. The chat route streams it
// (`streamText`); the model comparison runs it whole (`generateText`). Both use this, so the
// comparison measures what the app actually sends.
export async function replyRequest({ model, extraction, onchain, wallet, messages }: ReplyInput) {
  return {
    model: anthropic(model),
    ...chatConfig(model),
    system: buildChatSystemPrompt(extraction, onchain, wallet),
    messages: await convertToModelMessages(replyHistory(messages)),
  };
}
