import { popularById, toChainInfo } from "./onchain/registry";
import type { ChainInfo } from "./cards";

export type ExplorerKind = "address" | "tx" | "token";

// The bits of a chain needed to build explorer links (a ChainInfo satisfies this).
export type ExplorerRef = { key: string; explorer: string; explorerName: string };

export function explorerLink(chain: ExplorerRef, kind: ExplorerKind, value: string): string {
  return `${chain.explorer}/${kind}/${value}`;
}

// ChainInfo for one of the popular chains by id (undefined for others).
export function popularChainInfoById(id: number | undefined): ChainInfo | undefined {
  const entry = popularById(id);
  return entry && toChainInfo(entry);
}

export const shortHash = (v: string) => `${v.slice(0, 6)}…${v.slice(-4)}`;
