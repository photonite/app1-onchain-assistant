import type { UIMessage } from "ai";
import type { Card, ExecutionRecord } from "./cards";
import type { ExtractedIntent } from "./extract-intent";

export type ChatMessage = UIMessage<
  never,
  { extraction: ExtractedIntent; onchain: Card; suggestions: { items: string[] }; execution: ExecutionRecord }
>;
