"use client";

import { useChat } from "@ai-sdk/react";
import {
  Pencil,
  RotateCw,
  SendHorizontal,
  Sparkles,
  Square,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getChat, markBusy } from "@/lib/chat-registry";
import { saveConversation } from "@/lib/history";
import { describeModels } from "@/lib/models";
import { CHAINS, resolveChain, toChainInfo } from "@/lib/onchain/registry";
import type { ChatMessage } from "@/lib/types";
import { CardView } from "./cards";
import { Markdown } from "./markdown";
import { ActionButton, ChainContext, CopyButton, Tip } from "./web3";

const SUGGESTIONS = [
  "What's the current price of ETH?",
  "Show the balance of 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 on Base",
  "What can you help me with onchain?",
];

// What was recorded when the user executed the card at part `i` of this message.
function executionFor(message: ChatMessage, i: number) {
  for (const p of message.parts)
    if (p.type === "data-execution" && p.data.cardIndex === i) return p.data;
}

// The models recorded with a reply (none for replies saved before this was added).
function modelsOf(message: ChatMessage) {
  return message.parts.find((p) => p.type === "data-models")?.data;
}

function chainOf(message: ChatMessage) {
  for (const p of message.parts) {
    if (p.type === "data-onchain" && "chain" in p.data) return p.data.chain;
    if (p.type === "data-extraction" && p.data.chain) {
      const key = resolveChain(p.data.chain);
      if (key) return toChainInfo(CHAINS[key]);
    }
  }
}

function AgentAvatar() {
  return (
    <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-line bg-surface-2">
      <Sparkles className="size-3.5 text-accent-from" />
    </span>
  );
}

function Thinking() {
  return (
    <div className="flex min-h-7 items-center gap-2 text-sm text-muted">
      <span className="flex gap-1">
        {[0, 150, 300].map((d) => (
          <span
            key={d}
            className="size-1.5 animate-bounce rounded-full bg-accent-from"
            style={{ animationDelay: `${d}ms` }}
          />
        ))}
      </span>
      Analyzing your request…
    </div>
  );
}

const textOf = (m: ChatMessage) =>
  m.parts
    .flatMap((p) => (p.type === "text" ? [p.text] : []))
    .join("\n\n")
    .trim();

// Browser-level network failures arrive as cryptic messages like "Failed to fetch".
function describeError(error: Error | undefined): string {
  if (!error) return "This message didn't get a response.";
  return /failed to fetch|networkerror|load failed|network request failed/i.test(
    error.message,
  )
    ? "Couldn't reach the server. Check your connection and try again."
    : error.message;
}

export function Chat({
  id,
  initialMessages,
}: {
  id: string;
  initialMessages: ChatMessage[];
}) {
  const [input, setInput] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(
    null,
  );
  // The engine lives in a registry, not in this component, so switching to
  // another conversation doesn't cancel an in-flight reply.
  const chat = getChat(id, initialMessages);
  const { messages, sendMessage, regenerate, stop, status, error } =
    useChat<ChatMessage>({ chat });
  const endRef = useRef<HTMLDivElement>(null);
  const busy = status === "submitted" || status === "streaming";
  const last = messages.at(-1);
  const lastUserId = messages.findLast((m) => m.role === "user")?.id;
  // Follow-up questions attach to the last reply and only show once it's done.
  const suggestions =
    !busy && last?.role === "assistant"
      ? last.parts.find((p) => p.type === "data-suggestions")?.data.items
      : undefined;
  // Show the indicator inside the assistant's row until its text starts arriving.
  const waitingForText =
    busy &&
    (last?.role === "user" ||
      (last?.role === "assistant" &&
        !last.parts.some((p) => p.type === "text" && p.text.trim())));

  // A failed turn: an error, or a question that never got an answer (stopped, or
  // the page was reloaded mid-reply).
  const failed = !busy && (error !== undefined || last?.role === "user");

  // Persist whenever the conversation settles (not on every streamed chunk).
  useEffect(() => {
    if (status !== "streaming") saveConversation(id, messages);
  }, [id, messages, status]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, status]);

  // Re-send an edited question: it replaces that message and drops the reply after it.
  function saveEdit() {
    const text = editing?.text.trim();
    if (!editing || !text) return;
    markBusy(id);
    void sendMessage({ text, messageId: editing.id });
    setEditing(null);
  }

  function retry() {
    markBusy(id);
    void regenerate();
  }

  function submit(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    markBusy(id);
    sendMessage({ text: t });
    setInput("");
  }

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col px-4">
      <main className="flex-1 space-y-6 overflow-y-auto py-6">
        {messages.length === 0 && (
          <div className="flex flex-col items-center pt-[10vh] text-center">
            <h1 className="bg-gradient-to-r from-accent-from via-sky-300 to-accent-to bg-clip-text text-4xl font-bold tracking-tight text-transparent sm:text-5xl">
              Ask anything onchain
            </h1>
            <p className="mt-3 max-w-md text-muted">
              Check balances, look up transactions, get prices, and prepare
              transfers. Live data, straight from the chain.
            </p>
            <div className="mt-8 grid w-full gap-2 sm:grid-cols-3">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => submit(s)}
                  className="min-w-0 [overflow-wrap:anywhere] rounded-2xl border border-line bg-surface p-3 text-left text-sm text-foreground/80 transition hover:border-accent-from/60 hover:bg-surface-3"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) =>
          message.role === "user" ? (
            editing?.id === message.id ? (
              <div key={message.id} className="flex justify-end">
                <div className="w-full max-w-[85%] rounded-2xl border border-accent-from/60 bg-surface-2 p-2">
                  <textarea
                    autoFocus
                    rows={Math.min(8, editing.text.split("\n").length + 1)}
                    value={editing.text}
                    onChange={(e) =>
                      setEditing({ id: message.id, text: e.target.value })
                    }
                    onFocus={(e) =>
                      e.currentTarget.setSelectionRange(
                        e.currentTarget.value.length,
                        e.currentTarget.value.length,
                      )
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setEditing(null);
                      else if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        saveEdit();
                      }
                    }}
                    aria-label="Edit your message"
                    className="w-full resize-none bg-transparent px-2 py-1 outline-none"
                  />
                  <div className="mt-1 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className="rounded-full border border-line px-3 py-1 text-sm transition hover:bg-surface-3"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!editing.text.trim()}
                      onClick={saveEdit}
                      className="rounded-full bg-gradient-to-r from-accent-from to-accent-to px-3 py-1 text-sm font-semibold text-black transition hover:brightness-110 disabled:opacity-40"
                    >
                      Save &amp; resend
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div key={message.id} className="group flex flex-col items-end">
                <div className="min-w-0 max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-gradient-to-br from-accent-from to-indigo-500 px-4 py-2.5 text-white shadow-lg shadow-accent-from/20">
                  {message.parts.map((part, i) =>
                    part.type === "text" ? (
                      <span key={i}>{part.text}</span>
                    ) : null,
                  )}
                </div>
                <div className="mt-1 flex items-center gap-0.5 pr-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                  <CopyButton text={textOf(message)} />
                  {message.id === lastUserId && !busy && (
                    <ActionButton
                      label="Edit"
                      onClick={() =>
                        setEditing({ id: message.id, text: textOf(message) })
                      }
                    >
                      <Pencil className="size-3.5" />
                    </ActionButton>
                  )}
                </div>
              </div>
            )
          ) : (
            <div key={message.id} className="group flex items-start gap-3">
              <AgentAvatar />
              <ChainContext.Provider value={chainOf(message)}>
                <div className="min-w-0 flex-1">
                  {message.parts.map((part, i) =>
                    part.type === "text" ? (
                      part.text.trim() && (
                        <div
                          key={i}
                          className="my-2 min-w-0 break-words rounded-2xl rounded-tl-md border border-line bg-surface px-4 py-2.5 first:mt-0"
                        >
                          <Markdown>{part.text}</Markdown>
                        </div>
                      )
                    ) : part.type === "data-onchain" ? (
                      <CardView
                        key={i}
                        card={part.data}
                        ctx={{
                          chatId: id,
                          messageId: message.id,
                          cardIndex: i,
                          record: executionFor(message, i),
                        }}
                      />
                    ) : null,
                  )}
                  {waitingForText && message.id === last?.id && <Thinking />}
                  {/* Which model(s) wrote this reply. Older saved replies have none. */}
                  {!(busy && message.id === last?.id) && modelsOf(message) && (
                    <div className="mt-1 pl-1 text-[11px] text-muted">{describeModels(modelsOf(message)!)}</div>
                  )}
                  {/* Actions once the reply is done: copy its text, and retry the latest one. */}
                  {!(busy && message.id === last?.id) &&
                    (textOf(message) ||
                      (message.id === last?.id && !failed)) && (
                      <div className="mt-1 flex items-center gap-0.5 pl-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                        {textOf(message) && (
                          <CopyButton text={textOf(message)} />
                        )}
                        {message.id === last?.id && !failed && (
                          <ActionButton label="Retry" onClick={retry}>
                            <RotateCw className="size-3.5" />
                          </ActionButton>
                        )}
                      </div>
                    )}
                </div>
              </ChainContext.Provider>
            </div>
          ),
        )}

        {suggestions && suggestions.length > 0 && (
          <div className="flex flex-wrap gap-2 pl-10">
            {suggestions.map((q) => (
              <button
                key={q}
                onClick={() => submit(q)}
                className="rounded-full border border-line bg-surface px-3 py-1.5 text-left text-sm text-foreground/80 transition hover:border-accent-from/60 hover:bg-surface-3"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Before the assistant message exists, show its row with the indicator in place. */}
        {busy && last?.role === "user" && (
          <div className="flex items-start gap-3">
            <AgentAvatar />
            <div className="min-w-0 flex-1">
              <Thinking />
            </div>
          </div>
        )}
        {failed && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-700 dark:text-red-300"
          >
            <span>{describeError(error)}</span>
            <Tip label="Retry">
              <button
                type="button"
                onClick={retry}
                aria-label="Retry"
                className="flex size-7 shrink-0 items-center justify-center rounded-lg transition hover:bg-red-500/20"
              >
                <RotateCw className="size-4" />
              </button>
            </Tip>
          </div>
        )}
        <div ref={endRef} />
      </main>

      <form
        className="pb-4 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
      >
        <div className="flex items-center gap-2 rounded-2xl border border-line bg-surface-2 p-1.5 pl-4 shadow-xl shadow-black/30 backdrop-blur transition focus-within:border-accent-from/70">
          <input
            className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-muted"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about a wallet, token, or transaction…"
          />
          {busy ? (
            <button
              type="button"
              onClick={stop}
              aria-label="Stop"
              className="flex size-10 items-center justify-center rounded-xl border border-line bg-surface-3 transition hover:bg-surface-3"
            >
              <Square className="size-4 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send"
              className="flex size-10 items-center justify-center rounded-xl bg-gradient-to-br from-accent-from to-accent-to text-black transition hover:brightness-110 disabled:opacity-30"
            >
              <SendHorizontal className="size-4" />
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
