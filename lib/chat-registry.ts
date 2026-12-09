import { Chat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { ExecutionRecord } from "./cards";
import { saveConversation } from "./history";
import { ensureTitle } from "./titles";
import { getWalletContext } from "./wallet-context";
import type { ChatMessage } from "./types";

// One Chat engine per conversation, kept outside React so a reply keeps
// streaming (and gets saved) even when you switch to another conversation.
const chats = new Map<string, Chat<ChatMessage>>();

// Conversations that are currently generating a reply (for the sidebar).
const EMPTY: ReadonlySet<string> = new Set();
const busy = new Set<string>();
let busySnapshot: ReadonlySet<string> = EMPTY;
const listeners = new Set<() => void>();

function setBusy(id: string, on: boolean) {
  if (busy.has(id) === on) return;
  if (on) busy.add(id);
  else busy.delete(id);
  busySnapshot = new Set(busy);
  listeners.forEach((l) => l());
}

export const busyStore = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  },
  getSnapshot: () => busySnapshot,
  getServerSnapshot: () => EMPTY,
};

// Ask for follow-up questions once a reply is done, and attach them to that
// reply (so they are saved with the conversation). Best effort only.
async function addSuggestions(id: string, chat: Chat<ChatMessage>) {
  const last = chat.messages.at(-1);
  if (last?.role !== "assistant") return;
  try {
    const res = await fetch("/api/suggestions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ conversationId: id, messages: chat.messages.slice(-6) }),
    });
    const items: string[] = ((await res.json()) as { suggestions?: string[] }).suggestions ?? [];
    // Skip if the chat was deleted or moved on while we were waiting.
    const now = chat.messages;
    if (!items.length || chats.get(id) !== chat || chat.status !== "ready" || now.at(-1)?.id !== last.id) return;
    chat.messages = now.map((m) =>
      m.id === last.id
        ? { ...m, parts: [...m.parts.filter((p) => p.type !== "data-suggestions"), { type: "data-suggestions" as const, data: { items } }] }
        : m,
    );
    saveConversation(id, chat.messages);
  } catch {
    // no suggestions
  }
}

export function markBusy(id: string) {
  setBusy(id, true);
}

export function getChat(id: string, initialMessages: ChatMessage[]): Chat<ChatMessage> {
  let chat = chats.get(id);
  if (!chat) {
    const finish = (messages: ChatMessage[]) => {
      setBusy(id, false);
      saveConversation(id, messages);
    };
    chat = new Chat<ChatMessage>({
      id,
      messages: initialMessages,
      // Read at send time, so retries and edits also carry the current wallet.
      transport: new DefaultChatTransport({ api: "/api/chat", body: () => ({ wallet: getWalletContext() }) }),
      onFinish: ({ messages, isAbort, isError }) => {
        finish(messages);
        void ensureTitle(id);
        if (!isAbort && !isError && chat) void addSuggestions(id, chat);
      },
      onError: () => finish(chats.get(id)?.messages ?? []),
    });
    chats.set(id, chat);
  }
  return chat;
}

// Save what happened to an executed card into its message, so the card stays
// locked after a reload and the model can see the transaction hash later.
export function recordExecution(chatId: string, messageId: string, record: ExecutionRecord) {
  const chat = chats.get(chatId);
  if (!chat) return;
  chat.messages = chat.messages.map((m) =>
    m.id === messageId
      ? {
          ...m,
          parts: [
            ...m.parts.filter((p) => !(p.type === "data-execution" && p.data.cardIndex === record.cardIndex)),
            { type: "data-execution" as const, data: record },
          ],
        }
      : m,
  );
  saveConversation(chatId, chat.messages);
}

// Call after deleteConversation so the stopped chat can't save itself again.
export function disposeChat(id: string) {
  const chat = chats.get(id);
  chats.delete(id);
  setBusy(id, false);
  void chat?.stop();
}

export function disposeAllChats() {
  for (const id of [...chats.keys()]) disposeChat(id);
}
