// Server-only: pulls in viem's full chain list (hundreds of chains), which must
// not end up in the browser bundle. The browser gets chains via ChainInfo in cards.
import * as viemChains from "viem/chains";
import type { Chain } from "viem";
import { CHAINS, popularById, resolveChain, type ChainEntry, type ChainKey } from "./registry";

const ALL = (Object.values(viemChains) as unknown[]).filter(
  (c): c is Chain => typeof c === "object" && c !== null && "id" in c && "nativeCurrency" in c && "rpcUrls" in c,
);
const BY_ID = new Map(ALL.map((c) => [c.id, c]));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

function dynamicEntry(chain: Chain): ChainEntry | undefined {
  const rpc = chain.rpcUrls.default.http[0];
  if (!rpc) return undefined;
  return { key: `chain-${chain.id}`, chain, aliases: [], rpc, popular: false };
}

export function entryById(id: number): ChainEntry | undefined {
  const popular = popularById(id);
  if (popular) return popular;
  const chain = BY_ID.get(id);
  return chain && dynamicEntry(chain);
}

export function entryFor(key: ChainKey): ChainEntry | undefined {
  if (CHAINS[key]) return CHAINS[key];
  const m = /^chain-(\d+)$/.exec(key);
  return m ? entryById(Number(m[1])) : undefined;
}

// Resolve anything the user might say: a popular chain, a chain id ("chain 250", "250"),
// or the name of any chain viem knows about ("Fantom", "zkSync Era", "Sonic"...).
export function resolveAnyChain(input: string): ChainEntry | undefined {
  const text = input.trim();
  const popular = resolveChain(text);
  if (popular) return CHAINS[popular];

  const idMatch = /^(?:chain(?:\s*id)?\s*[:#]?\s*)?(\d{1,10})$/i.exec(text);
  if (idMatch) return entryById(Number(idMatch[1]));

  const n = norm(text);
  if (!n) return undefined;
  const exact = ALL.filter((c) => norm(c.name) === n);
  const candidates = exact.length ? exact : ALL.filter((c) => norm(c.name).startsWith(n) || n.startsWith(norm(c.name)));
  // Prefer mainnets, then the shortest (most generic) name.
  const best = [...candidates].sort((a, b) => Number(!!a.testnet) - Number(!!b.testnet) || a.name.length - b.name.length)[0];
  return best && dynamicEntry(best);
}
