"use client";

import { Activity, CheckCircle2, Loader2, Trash2, XCircle, X } from "lucide-react";
import { useSyncExternalStore } from "react";
import { removeTracked, clearFinished, trackerStore, type TrackedTx } from "@/lib/tx-tracker";
import { AddressChip, Tip } from "./web3";

function ago(ts: number): string {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(ts).toLocaleDateString();
}

function StatusIcon({ status }: { status: TrackedTx["status"] }) {
  if (status === "pending") return <Loader2 className="size-4 animate-spin text-amber-500" />;
  if (status === "success") return <CheckCircle2 className="size-4 text-emerald-500" />;
  if (status === "reverted") return <XCircle className="size-4 text-red-500" />;
  return <XCircle className="size-4 text-muted" />;
}

const STATUS_TEXT: Record<TrackedTx["status"], string> = {
  pending: "Pending",
  success: "Confirmed",
  reverted: "Reverted",
  not_found: "Not found",
};

function useTxs() {
  return useSyncExternalStore(trackerStore.subscribe, trackerStore.getSnapshot, trackerStore.getServerSnapshot);
}

// Header toggle for the transactions sidebar, with a badge counting pending ones.
export function TxTrackerButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const pending = useTxs().filter((t) => t.status === "pending").length;

  return (
    <Tip label={open ? "Hide transactions" : "Show transactions"}>
      <button
        type="button"
        aria-label="Tracked transactions"
        aria-expanded={open}
        onClick={onToggle}
        className={`relative flex size-9 items-center justify-center rounded-full border border-line transition hover:bg-surface-3 hover:text-foreground ${
          open ? "bg-surface-3 text-foreground" : "bg-surface-2 text-muted"
        }`}
      >
        <Activity className="size-4" />
        {pending > 0 && (
          <span className="absolute -right-1 -top-1 flex size-4 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold text-black">
            {pending}
          </span>
        )}
      </button>
    </Tip>
  );
}

// Right sidebar: docked beside the chat on wide screens, a slide-over drawer on narrow ones.
export function TxSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const txs = useTxs();
  const finished = txs.filter((t) => t.status !== "pending").length;

  return (
    <>
      {open && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={onClose} />}
      <aside
        aria-label="Transactions"
        className={`fixed inset-y-0 right-0 z-40 flex w-80 max-w-[calc(100vw-2rem)] flex-col border-l border-line bg-popover transition-transform md:static md:z-auto md:max-w-none md:bg-surface md:backdrop-blur ${
          open ? "translate-x-0" : "translate-x-full md:hidden"
        }`}
      >
        <div className="flex items-center justify-between p-3">
          <h2 className="text-sm font-semibold">Transactions</h2>
          <div className="flex items-center gap-2">
            {finished > 0 && (
              <button onClick={clearFinished} className="flex items-center gap-1 text-xs text-muted hover:text-foreground">
                <Trash2 className="size-3.5" />
                Clear finished
              </button>
            )}
            <button
              aria-label="Close transactions"
              onClick={onClose}
              className="flex size-6 items-center justify-center rounded-md text-muted hover:bg-surface-3 hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
        </div>
        {txs.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted">
            No tracked transactions yet. Transfers you send, and pending transactions you choose to track, show up here.
          </p>
        ) : (
          <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
            {txs.map((t) => (
              <li key={`${t.chain.key}:${t.hash}`} className="group flex items-start gap-2 rounded-lg px-2 py-2 hover:bg-surface-2">
                <span className="mt-0.5">
                  <StatusIcon status={t.status} />
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <div className="break-words">{t.label}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                    <span>
                      {STATUS_TEXT[t.status]} · {t.chain.name} · {ago(t.addedAt)}
                    </span>
                  </div>
                  <div className="mt-1">
                    <AddressChip value={t.hash} kind="tx" chain={t.chain} />
                  </div>
                </div>
                <Tip label="Stop tracking">
                  <button
                    aria-label="Stop tracking"
                    onClick={() => removeTracked(t.hash, t.chain)}
                    className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted hover:bg-surface-3 hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </Tip>
              </li>
            ))}
          </ul>
        )}
      </aside>
    </>
  );
}
