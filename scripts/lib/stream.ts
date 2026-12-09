import type { ChatMessage } from "../../lib/types";

// Reads the chat route's UI message stream (server-sent events) back into an assistant message,
// the way the browser does, so a scripted conversation can feed it to the next turn.
export function parseUiStream(body: string, id: string): ChatMessage {
  const parts: ChatMessage["parts"] = [];
  const textParts = new Map<string, { type: "text"; text: string }>();
  for (const line of body.split("\n")) {
    if (!line.startsWith("data:")) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === "[DONE]") continue;
    let chunk: { type?: string; id?: string; delta?: string; data?: unknown };
    try {
      chunk = JSON.parse(payload);
    } catch {
      continue;
    }
    if (chunk.type === "text-start" && chunk.id) {
      const part = { type: "text" as const, text: "" };
      textParts.set(chunk.id, part);
      parts.push(part);
    } else if (chunk.type === "text-delta" && chunk.id) {
      const part = textParts.get(chunk.id);
      if (part) part.text += chunk.delta ?? "";
    } else if (chunk.type?.startsWith("data-")) {
      parts.push({ type: chunk.type, data: chunk.data } as ChatMessage["parts"][number]);
    }
  }
  return { id, role: "assistant", parts };
}
