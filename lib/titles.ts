import { conversationStore, firstUserText, setConversationTitle } from "./history";

const inflight = new Set<string>();

// Ask the model for a title summarizing the conversation's first message,
// unless it already has one for that message. Best effort: on any failure the
// placeholder title just stays.
export async function ensureTitle(id: string) {
  const conv = conversationStore.getSnapshot().find((c) => c.id === id);
  if (!conv || inflight.has(id)) return;
  const first = firstUserText(conv.messages);
  if (!first || conv.titledFrom === first) return;
  inflight.add(id);
  try {
    const res = await fetch("/api/title", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: first, conversationId: id, messageId: conv.messages.find((m) => m.role === "user")?.id }),
    });
    const { title } = (await res.json()) as { title?: string | null };
    if (title) setConversationTitle(id, title, first);
  } catch {
    // keep the placeholder
  } finally {
    inflight.delete(id);
  }
}

// One-time catch-up for conversations saved before AI titles existed (one at a time).
let backfilled = false;
export async function backfillTitles() {
  if (backfilled) return;
  backfilled = true;
  for (const c of [...conversationStore.getSnapshot()]) await ensureTitle(c.id);
}
