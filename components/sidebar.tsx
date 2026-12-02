"use client";

import { Loader2, MessageSquare, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Conversation } from "@/lib/history";
import { ConfirmDialog } from "./confirm-dialog";
import { Tip } from "./web3";

function timeAgo(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ts).toLocaleDateString();
}

type Pending = { type: "one"; id: string; title: string } | { type: "all" } | null;

export function Sidebar({
  conversations,
  busyIds,
  activeId,
  open,
  onClose,
  onSelect,
  onNew,
  onDelete,
  onDeleteAll,
}: {
  conversations: Conversation[];
  busyIds: ReadonlySet<string>;
  activeId: string;
  open: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onDeleteAll: () => void;
}) {
  const [pending, setPending] = useState<Pending>(null);

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={onClose} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-line bg-popover transition-transform md:static md:z-auto md:translate-x-0 md:bg-surface md:backdrop-blur ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="p-3">
          <button
            onClick={() => {
              onNew();
              onClose();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-line bg-surface-2 py-2 text-sm font-medium transition hover:border-accent-from/60 hover:bg-surface-3"
          >
            <Plus className="size-4" />
            New chat
          </button>
        </div>

        <div className="px-4 pb-1 text-xs font-medium uppercase tracking-wider text-muted">History</div>
        <nav className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-2">
          {conversations.length === 0 && <p className="px-2 py-3 text-sm text-muted">No conversations yet.</p>}
          {conversations.map((c) => (
            <div key={c.id} className="group relative">
              <button
                onClick={() => {
                  onSelect(c.id);
                  onClose();
                }}
                className={`flex w-full items-start gap-2 rounded-lg px-2 py-2 pr-9 text-left text-sm transition hover:bg-surface-3 ${
                  c.id === activeId ? "bg-surface-3" : ""
                }`}
              >
                {busyIds.has(c.id) ? (
                  <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin text-accent-from" />
                ) : (
                  <MessageSquare className="mt-0.5 size-4 shrink-0 text-muted" />
                )}
                <span className="min-w-0">
                  <span className="block truncate">{c.title}</span>
                  <span className="block text-xs text-muted">{busyIds.has(c.id) ? "Generating…" : timeAgo(c.updatedAt)}</span>
                </span>
              </button>
              <Tip label="Delete conversation">
                <button
                  aria-label={`Delete conversation: ${c.title}`}
                  onClick={() => setPending({ type: "one", id: c.id, title: c.title })}
                  className="absolute right-1.5 top-2 flex size-6 items-center justify-center rounded-md text-muted transition hover:bg-red-500/15 hover:text-red-500 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </Tip>
            </div>
          ))}
        </nav>

        <div className="border-t border-line p-3">
          <button
            disabled={conversations.length === 0}
            onClick={() => setPending({ type: "all" })}
            className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-sm text-muted transition hover:bg-red-500/10 hover:text-red-500 disabled:pointer-events-none disabled:opacity-40"
          >
            <Trash2 className="size-4" />
            Delete all conversations
          </button>
        </div>
      </aside>

      {pending?.type === "one" && (
        <ConfirmDialog
          title="Delete this conversation?"
          confirmLabel="Delete"
          onCancel={() => setPending(null)}
          onConfirm={() => {
            onDelete(pending.id);
            setPending(null);
          }}
        >
          “{pending.title}” will be permanently removed from this browser. This can&apos;t be undone.
        </ConfirmDialog>
      )}
      {pending?.type === "all" && (
        <ConfirmDialog
          title={`Delete all ${conversations.length} conversation${conversations.length === 1 ? "" : "s"}?`}
          confirmLabel="Delete all"
          onCancel={() => setPending(null)}
          onConfirm={() => {
            onDeleteAll();
            setPending(null);
          }}
        >
          Your entire chat history will be permanently removed from this browser. This can&apos;t be undone.
        </ConfirmDialog>
      )}
    </>
  );
}
