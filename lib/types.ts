import type { UIMessage } from "ai";
import type { Card, ExecutionRecord } from "./cards";
import type { ExtractedIntent } from "./extract-intent";
import type { ModelsInUse } from "./models";

export type ChatMessage = UIMessage<
  never,
  { extraction: ExtractedIntent; onchain: Card; suggestions: { items: string[] }; execution: ExecutionRecord; models: ModelsInUse }
>;
