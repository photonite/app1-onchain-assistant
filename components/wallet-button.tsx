"use client";

import { Check, ChevronDown, LogOut, Wallet, X } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useConfig, useConnect, useConnection, useConnectors, useDisconnect } from "wagmi";
import type { ChainInfo } from "@/lib/cards";
import { popularChainInfoById } from "@/lib/explorer";
import { POPULAR_CHAINS, TESTNET_CHAINS, toChainInfo } from "@/lib/onchain/registry";
import { switchWalletChain, walletErrorMessage } from "@/lib/wallet";
import { AddressChip, Avatar } from "./web3";

const WalletModalContext = createContext({ openConnect: () => {} });
export const useWalletModal = () => useContext(WalletModalContext);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <WalletModalContext.Provider value={{ openConnect: () => setOpen(true) }}>
      {children}
      {open && <ConnectModal onClose={() => setOpen(false)} />}
    </WalletModalContext.Provider>
  );
}

function ConnectModal({ onClose }: { onClose: () => void }) {
  const connectors = useConnectors();
  const { mutate, isPending, variables } = useConnect();
  const [error, setError] = useState<string>();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Hide the generic fallback when real wallets were discovered.
  const list = connectors.filter((c) => c.id !== "injected" || connectors.length === 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-label="Connect a wallet"
        className="w-full max-w-sm rounded-2xl border border-line bg-popover p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Connect a wallet</h2>
          <button aria-label="Close" onClick={onClose} className="rounded-md p-1 text-muted hover:bg-surface-3 hover:text-white">
            <X className="size-4" />
          </button>
        </div>
        <ul className="space-y-2">
          {list.map((c) => (
            <li key={c.uid}>
              <button
                disabled={isPending}
                onClick={() => {
                  setError(undefined);
                  mutate(
                    { connector: c },
                    {
                      onSuccess: onClose,
                      onError: (e) =>
                        setError(
                          /provider not found/i.test(e.message)
                            ? "No browser wallet detected. Install MetaMask or another wallet extension."
                            : /reject|denied/i.test(e.message)
                              ? "Connection request was rejected."
                              : e.message,
                        ),
                    },
                  );
                }}
                className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left transition hover:border-accent-from/60 hover:bg-surface-3 disabled:opacity-60"
              >
                {c.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element -- wallet-provided data URI
                  <img src={c.icon} alt="" className="size-7 rounded-md" />
                ) : (
                  <Wallet className="size-7 text-muted" />
                )}
                <span className="font-medium">{c.id === "injected" ? "Browser wallet" : c.name}</span>
                {isPending && variables?.connector === c && <span className="ml-auto text-xs text-muted">Connecting…</span>}
              </button>
            </li>
          ))}
        </ul>
        {error && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
        <p className="mt-4 text-xs text-muted">Connecting only shares your public address. Every transaction still needs your approval in the wallet.</p>
      </div>
    </div>
  );
}

function Blockie({ address }: { address: string }) {
  const n = parseInt(address.slice(2, 8), 16);
  return (
    <span
      className="size-5 rounded-full"
      style={{ background: `linear-gradient(135deg, hsl(${n % 360} 80% 60%), hsl(${(n >> 3) % 360} 80% 45%))` }}
    />
  );
}

export function WalletButton() {
  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const { address, isConnected, chainId, chain } = useConnection();
  // Chains outside the curated list are described by the server, once per chain.
  const [fetched, setFetched] = useState<Record<number, ChainInfo>>({});
  const chainInfo = popularChainInfoById(chainId) ?? (chainId ? fetched[chainId] : undefined);
  const chainName = chainInfo?.name ?? chain?.name ?? `Chain ${chainId}`;
  const { mutate: disconnect } = useDisconnect();
  const { openConnect } = useWalletModal();
  const config = useConfig();
  const [open, setOpen] = useState(false);
  const [switchError, setSwitchError] = useState<string>();

  useEffect(() => {
    if (!chainId || popularChainInfoById(chainId) || fetched[chainId]) return;
    fetch(`/api/chain?id=${chainId}`)
      .then((r) => (r.ok ? (r.json() as Promise<ChainInfo>) : undefined))
      .then((info) => info && setFetched((f) => ({ ...f, [chainId]: info })))
      .catch(() => {});
  }, [chainId, fetched]);

  async function switchTo(id: number) {
    const entry = [...POPULAR_CHAINS, ...TESTNET_CHAINS].find((e) => e.chain.id === id);
    if (!entry) return;
    setSwitchError(undefined);
    try {
      await switchWalletChain(config, toChainInfo(entry));
    } catch (e) {
      setSwitchError(walletErrorMessage(e));
    }
  }

  if (!mounted) return <div className="h-9 w-36" />;

  if (!isConnected || !address) {
    return (
      <button
        onClick={openConnect}
        className="inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-r from-accent-from to-accent-to px-4 text-sm font-semibold text-black shadow-lg shadow-accent-from/20 transition hover:brightness-110"
      >
        <Wallet className="size-4" />
        Connect wallet
      </button>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface-2 pl-2 pr-3 text-sm transition hover:bg-surface-3"
      >
        <span className="flex items-center gap-1.5 border-r border-line pr-2" title={`Connected to ${chainName}`}>
          <Avatar symbol={chainName} icon={chainInfo?.icon} size="size-4" />
          <span className="hidden text-xs font-medium sm:inline">{chainName}</span>
        </span>
        <Blockie address={address} />
        <span className="font-mono text-xs">{`${address.slice(0, 6)}…${address.slice(-4)}`}</span>
        <ChevronDown className="size-3.5 text-muted" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-72 rounded-xl border border-line bg-popover p-3 shadow-2xl">
            <div className="mb-3 space-y-1 text-sm">
              <div className="text-xs text-muted">Connected account</div>
              <AddressChip value={address} chain={popularChainInfoById(chainId)} />
              <div className="pt-1 text-xs text-muted">Network</div>
              <div>{chainName}</div>
            </div>
            <div className="mb-3 border-t border-line pt-2">
              <div className="mb-1 text-xs text-muted">Switch network</div>
              <ul className="max-h-48 space-y-0.5 overflow-y-auto">
                {[...POPULAR_CHAINS, ...TESTNET_CHAINS].map((e, i) => (
                  <li key={e.key}>
                    {i === POPULAR_CHAINS.length && <div className="px-2 pb-1 pt-2 text-xs text-muted">Testnets</div>}
                    <button
                      onClick={() => switchTo(e.chain.id)}
                      className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-sm hover:bg-surface-3"
                    >
                      {e.chain.name}
                      {e.chain.id === chainId && <Check className="size-4 text-emerald-500" />}
                    </button>
                  </li>
                ))}
              </ul>
              {switchError && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{switchError}</p>}
            </div>
            <button
              onClick={() => {
                disconnect();
                setOpen(false);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10"
            >
              <LogOut className="size-4" />
              Disconnect
            </button>
          </div>
        </>
      )}
    </div>
  );
}
