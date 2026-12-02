import type { ChatMessage } from "./types";

// Conversations live only in this browser's localStorage.
export type Conversation = {
  id: string;
  title: string;
  // The first message the AI title was generated from. If the first message
  // changes (edited), the title is stale and gets regenerated.
  titledFrom?: string;
  updatedAt: number;
  messages: ChatMessage[];
};

const KEY = "onchain-chats:v1";
const ACTIVE_KEY = "onchain-active-chat:v1";
const EMPTY: Conversation[] = [];

// Ids the user deleted. The open chat saves itself when it unmounts, which
// would otherwise bring a just-deleted conversation back. Ids are random and
// never reused, so remembering them for the session is safe.
const deleted = new Set<string>();

let cache: Conversation[] | null = null;
const listeners = new Set<() => void>();

function read(): Conversation[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function commit(list: Conversation[]) {
  // On quota errors, drop the oldest conversations until it fits.
  let toStore = list;
  for (;;) {
    try {
      localStorage.setItem(KEY, JSON.stringify(toStore));
      break;
    } catch {
      if (toStore.length <= 1) break;
      toStore = toStore.slice(0, -1);
    }
  }
  cache = toStore;
  listeners.forEach((l) => l());
}

export const conversationStore = {
  subscribe(cb: () => void) {
    listeners.add(cb);
    // Keep other tabs in sync.
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) {
        cache = null;
        cb();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(cb);
      window.removeEventListener("storage", onStorage);
    };
  },
  getSnapshot(): Conversation[] {
    return (cache ??= read());
  },
  getServerSnapshot(): Conversation[] {
    return EMPTY;
  },
};

export function newId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

// Id for the chat shown when nothing is stored yet. Created lazily so it is
// never evaluated while prerendering (call it only on the client, after mount).
let initialId: string | null = null;
export function getInitialChatId(): string {
  return (initialId ??= newId());
}

export function firstUserText(messages: ChatMessage[]): string {
  const first = messages.find((m) => m.role === "user");
  return first?.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join(" ").trim() ?? "";
}

// Placeholder until the AI title arrives.
function titleOf(messages: ChatMessage[]): string {
  const text = firstUserText(messages);
  return text ? (text.length > 48 ? `${text.slice(0, 48)}…` : text) : "New chat";
}

export function saveConversation(id: string, messages: ChatMessage[]) {
  if (!messages.length || deleted.has(id)) return;
  // Thinking blocks are never needed again, and only the latest reply's
  // follow-up suggestions are ever shown, so don't store the rest.
  const clean = messages.map((m, i) => ({
    ...m,
    parts: m.parts.filter((p) => p.type !== "reasoning" && (p.type !== "data-suggestions" || i === messages.length - 1)),
  }));
  const list = conversationStore.getSnapshot();
  const existing = list.find((c) => c.id === id);
  // Merely viewing a conversation must not reorder it.
  if (existing && JSON.stringify(existing.messages) === JSON.stringify(clean)) return;
  // Keep the AI title only while the message it summarized is unchanged.
  const keepTitle = !!existing?.titledFrom && existing.titledFrom === firstUserText(clean);
  const updated: Conversation = {
    id,
    title: keepTitle ? existing.title : titleOf(clean),
    titledFrom: keepTitle ? existing.titledFrom : undefined,
    updatedAt: Date.now(),
    messages: clean,
  };
  commit([updated, ...list.filter((c) => c.id !== id)]);
}

// Set the AI-generated title without touching order or timestamps.
export function setConversationTitle(id: string, title: string, titledFrom: string) {
  const list = conversationStore.getSnapshot();
  const conv = list.find((c) => c.id === id);
  // Ignore if deleted, or if the first message changed while the title was being generated.
  if (!conv || deleted.has(id) || firstUserText(conv.messages) !== titledFrom) return;
  commit(list.map((c) => (c.id === id ? { ...c, title, titledFrom } : c)));
}

export function deleteConversation(id: string) {
  deleted.add(id);
  commit(conversationStore.getSnapshot().filter((c) => c.id !== id));
}

// `openIds`: chats open on screen that may not be saved yet but must not be saved later.
export function deleteAllConversations(openIds: string[] = []) {
  for (const c of conversationStore.getSnapshot()) deleted.add(c.id);
  for (const id of openIds) deleted.add(id);
  commit([]);
}

export function getActiveId(): string | null {
  try {
    return localStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}

export function setActiveId(id: string) {
  try {
    localStorage.setItem(ACTIVE_KEY, id);
  } catch {
    // not persisted
  }
}
