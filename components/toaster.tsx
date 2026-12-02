"use client";

import { CheckCircle2, Info, X, XCircle } from "lucide-react";
import { useSyncExternalStore } from "react";
import { dismissToast, toastStore } from "@/lib/tx-tracker";
import { AddressChip } from "./web3";

const ICONS = {
  success: <CheckCircle2 className="size-5 text-emerald-500" />,
  error: <XCircle className="size-5 text-red-500" />,
  info: <Info className="size-5 text-sky-500" />,
};

export function Toaster() {
  const toasts = useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot, toastStore.getServerSnapshot);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2">
      {toasts.map((t) => (
        <div key={t.id} role="status" className="pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-popover p-3 shadow-2xl">
          <span className="mt-0.5">{ICONS[t.tone]}</span>
          <div className="min-w-0 flex-1 text-sm">
            <div className="break-words">{t.text}</div>
            <div className="mt-1">
              <AddressChip value={t.hash} kind="tx" chain={t.chain} />
            </div>
          </div>
          <button aria-label="Dismiss" onClick={() => dismissToast(t.id)} className="rounded-md p-1 text-muted hover:bg-surface-3 hover:text-foreground">
            <X className="size-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
