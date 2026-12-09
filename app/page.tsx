"use client";

import { Hexagon, PanelLeft, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Chat } from "@/components/chat";
import { busyStore, disposeAllChats, disposeChat } from "@/lib/chat-registry";
import { ModelBadge } from "@/components/model-badge";
import { Sidebar } from "@/components/sidebar";
import { ThemeToggle } from "@/components/theme-toggle";
import { Toaster } from "@/components/toaster";
import { TxSidebar, TxTrackerButton } from "@/components/tx-panel";
import { WalletButton } from "@/components/wallet-button";
import {
  conversationStore,
  deleteAllConversations,
  deleteConversation,
  getActiveId,
  getInitialChatId,
  newId,
  setActiveId,
} from "@/lib/history";
import { backfillTitles } from "@/lib/titles";
import { startTracking } from "@/lib/tx-tracker";

export default function Home() {
  const conversations = useSyncExternalStore(
    conversationStore.subscribe,
    conversationStore.getSnapshot,
    conversationStore.getServerSnapshot,
  );
  const busyIds = useSyncExternalStore(busyStore.subscribe, busyStore.getSnapshot, busyStore.getServerSnapshot);
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const [chosen, setChosen] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [txOpen, setTxOpen] = useState(false);

  // Watch tracked transactions (also resumes any that were pending before a reload).
  useEffect(() => startTracking(), []);

  // Give older conversations AI titles once (new ones get theirs after their first reply).
  useEffect(() => {
    if (mounted) void backfillTitles();
  }, [mounted]);

  // On load, reopen the conversation you were last in (if it still exists).
  const stored = useMemo(() => (mounted ? getActiveId() : null), [mounted]);
  const activeId =
    chosen ??
    (stored && conversations.some((c) => c.id === stored) ? stored : mounted ? getInitialChatId() : "");

  function open(id: string) {
    setChosen(id);
    setActiveId(id);
  }

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex w-full shrink-0 items-center justify-between border-b border-line px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <button
            aria-label="Open chat history"
            onClick={() => setSidebarOpen(true)}
            className="flex size-9 items-center justify-center rounded-full border border-line bg-surface-2 text-muted transition hover:bg-surface-3 hover:text-foreground md:hidden"
          >
            <PanelLeft className="size-4" />
          </button>
          <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-accent-from to-accent-to shadow-lg shadow-accent-from/30">
            <Hexagon className="size-5 text-black" strokeWidth={2.5} />
          </span>
          <div className="leading-tight">
            <div className="font-semibold tracking-tight">Onchain Assistant</div>
            <div className="hidden text-xs text-muted sm:block">Ethereum · Base · Optimism · Arbitrum · Polygon</div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <ModelBadge />
          <TxTrackerButton open={txOpen} onToggle={() => setTxOpen((o) => !o)} />
          <ThemeToggle />
          <WalletButton />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <Sidebar
          conversations={conversations}
          busyIds={busyIds}
          activeId={activeId}
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onSelect={open}
          onNew={() => open(newId())}
          onDelete={(id) => {
            deleteConversation(id); // first, so the stopped chat can't re-save itself
            disposeChat(id);
            if (id === activeId) open(newId());
          }}
          onDeleteAll={() => {
            deleteAllConversations([activeId]);
            disposeAllChats();
            open(newId());
          }}
        />

        <div className="flex min-w-0 flex-1 flex-col">
          {mounted && (
            <Chat
              key={activeId}
              id={activeId}
              initialMessages={conversations.find((c) => c.id === activeId)?.messages ?? []}
            />
          )}

          <footer
            role="note"
            className="flex items-center justify-center gap-2 px-4 pb-3 text-center text-xs text-amber-800 dark:text-amber-300"
          >
            <TriangleAlert className="size-3.5 shrink-0" />
            <p>
              <strong className="font-semibold">Experimental personal project.</strong> Not audited and not meant for
              production or real funds. Data is read live from public RPCs, so use testnets or throwaway wallets and
              verify every transaction in your wallet before sending funds.{" "}
              <a
                href="https://github.com/photonite/app1-onchain-assistant/blob/main/DISCLAIMER.md"
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2 hover:opacity-80"
              >
                Details
              </a>
            </p>
          </footer>
        </div>

        <TxSidebar open={txOpen} onClose={() => setTxOpen(false)} />
      </div>
      <Toaster />
    </div>
  );
}
