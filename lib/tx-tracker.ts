import { createPublicClient, http, type Hash, type PublicClient } from "viem";
import type { ChainInfo } from "./cards";
import { toViemChain } from "./onchain/chain-info";
import { CHAINS, toChainInfo } from "./onchain/registry";

// Transactions being watched until they confirm. Kept in localStorage so
// tracking survives reloads; polling runs client-side against public RPCs.
export type TrackedTx = {
  hash: string;
  chain: ChainInfo;
  label: string;
  status: "pending" | "success" | "reverted" | "not_found";
  block?: string;
  addedAt: number;
  updatedAt: number;
};

export type Toast = { id: number; tone: "success" | "error" | "info"; text: string; chain: ChainInfo; hash: string };

const KEY = "onchain-txs:v1";
const MAX_TRACKED = 50;
const POLL_MS = 5000;
// A hash no node has ever heard of after this long is probably dropped or on another chain.
const GIVE_UP_MS = 15 * 60 * 1000;
const EMPTY: TrackedTx[] = [];

let cache: TrackedTx[] | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function read(): TrackedTx[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(parsed)) return [];
    // Older entries stored just a chain key; upgrade them to full chain info.
    return parsed.flatMap((t) => {
      if (typeof t.chain !== "string") return [t];
      const entry = CHAINS[t.chain];
      return entry ? [{ ...t, chain: toChainInfo(entry) }] : [];
    });
  } catch {
    return [];
  }
}

function commit(list: TrackedTx[]) {
  cache = list.slice(0, MAX_TRACKED);
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    // not persisted
  }
  emit();
}

export const trackerStore = {
  subscribe(cb: () => void) {
    listeners.add(cb);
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
  getSnapshot: (): TrackedTx[] => (cache ??= read()),
  getServerSnapshot: (): TrackedTx[] => EMPTY,
};

const same = (t: TrackedTx, hash: string, chain: ChainInfo) => t.hash.toLowerCase() === hash.toLowerCase() && t.chain.key === chain.key;

export function trackTransaction(hash: string, chain: ChainInfo, label: string) {
  const list = trackerStore.getSnapshot();
  const existing = list.find((t) => same(t, hash, chain));
  const now = Date.now();
  if (existing && existing.status !== "not_found") return;
  const entry: TrackedTx = { hash, chain, label, status: "pending", addedAt: now, updatedAt: now };
  commit([entry, ...list.filter((t) => t !== existing)]);
  void pollOnce(); // check right away instead of waiting for the next tick
}

export function removeTracked(hash: string, chain: ChainInfo) {
  commit(trackerStore.getSnapshot().filter((t) => !same(t, hash, chain)));
}

export function clearFinished() {
  commit(trackerStore.getSnapshot().filter((t) => t.status === "pending"));
}

// ---------- toasts ----------

const NO_TOASTS: Toast[] = [];
let toasts = NO_TOASTS;
let toastId = 0;
const toastListeners = new Set<() => void>();
const emitToasts = () => toastListeners.forEach((l) => l());

export const toastStore = {
  subscribe(cb: () => void) {
    toastListeners.add(cb);
    return () => {
      toastListeners.delete(cb);
    };
  },
  getSnapshot: () => toasts,
  getServerSnapshot: () => NO_TOASTS,
};

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emitToasts();
}

function pushToast(t: Omit<Toast, "id">) {
  const id = ++toastId;
  toasts = [...toasts, { ...t, id }];
  emitToasts();
  setTimeout(() => dismissToast(id), 8000);
}

// ---------- polling ----------

const clients = new Map<string, PublicClient>();
function clientFor(info: ChainInfo): PublicClient {
  let c = clients.get(info.key);
  if (!c) {
    c = createPublicClient({ chain: toViemChain(info), transport: http(info.rpc) }) as PublicClient;
    clients.set(info.key, c);
  }
  return c;
}

function update(hash: string, chain: ChainInfo, patch: Partial<TrackedTx>) {
  commit(trackerStore.getSnapshot().map((t) => (same(t, hash, chain) ? { ...t, ...patch, updatedAt: Date.now() } : t)));
}

let polling = false;
async function pollOnce() {
  if (polling) return;
  polling = true;
  try {
    const pending = trackerStore.getSnapshot().filter((t) => t.status === "pending");
    await Promise.all(
      pending.map(async (t) => {
        const client = clientFor(t.chain);
        try {
          const receipt = await client.getTransactionReceipt({ hash: t.hash as Hash });
          update(t.hash, t.chain, { status: receipt.status, block: receipt.blockNumber.toString() });
          pushToast({
            tone: receipt.status === "success" ? "success" : "error",
            text: `${t.label} ${receipt.status === "success" ? "confirmed" : "reverted"}`,
            chain: t.chain,
            hash: t.hash,
          });
        } catch {
          // No receipt yet (still pending) or a network hiccup: try again next tick.
          if (Date.now() - t.addedAt > GIVE_UP_MS) {
            try {
              await client.getTransaction({ hash: t.hash as Hash });
            } catch (e) {
              if ((e as Error).name === "TransactionNotFoundError") {
                update(t.hash, t.chain, { status: "not_found" });
                pushToast({ tone: "info", text: `${t.label}: not found on ${t.chain.name}`, chain: t.chain, hash: t.hash });
              }
            }
          }
        }
      }),
    );
  } finally {
    polling = false;
  }
}

// Start watching pending transactions (call once from the app shell).
export function startTracking(): () => void {
  void pollOnce();
  const timer = setInterval(() => void pollOnce(), POLL_MS);
  return () => clearInterval(timer);
}
