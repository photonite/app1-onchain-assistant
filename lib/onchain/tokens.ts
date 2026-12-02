import { getAddress, isAddress, type Address } from "viem";
import { TOKENS, type ChainEntry } from "./registry";

export type ResolvedToken =
  | { type: "native" }
  | { type: "erc20"; address: Address; symbol?: string; decimals?: number; trusted: boolean };

type ListToken = { chainId: number; address: string; symbol: string; decimals: number };

// The Uniswap default token list: a curated list of ~2000 tokens across chains.
// Cached in memory; a failed fetch just means we rely on the built-in tokens.
const LIST_URL = "https://tokens.uniswap.org";
const TTL_MS = 60 * 60 * 1000;
let listCache: { at: number; tokens: ListToken[] } | null = null;

async function tokenList(): Promise<ListToken[]> {
  if (listCache && Date.now() - listCache.at < TTL_MS) return listCache.tokens;
  try {
    const res = await fetch(LIST_URL, { signal: AbortSignal.timeout(8000) });
    const data = (await res.json()) as { tokens?: ListToken[] };
    if (Array.isArray(data.tokens)) {
      listCache = { at: Date.now(), tokens: data.tokens };
      return listCache.tokens;
    }
  } catch {
    // fall through to stale cache / empty
  }
  return listCache?.tokens ?? [];
}

// Words people use for the native coin of a chain.
function nativeAliases(entry: ChainEntry): string[] {
  const symbol = entry.chain.nativeCurrency.symbol.toUpperCase();
  return symbol === "POL" ? ["POL", "MATIC"] : [symbol];
}

export function addressIssue(value: string): string | undefined {
  if (!isAddress(value, { strict: false })) {
    return `"${value}" isn't a valid address (expected 0x followed by 40 hex characters).`;
  }
  // Mixed-case addresses carry a checksum; a mismatch usually means a typo.
  if (!isAddress(value)) {
    return `"${value}" has an invalid checksum, so it may contain a typo. Please double-check it.`;
  }
}

// Turn what the user said ("USDC", "PEPE", "0x...") into a token on this chain.
export async function resolveToken(entry: ChainEntry, raw: string): Promise<{ token?: ResolvedToken; issue?: string }> {
  const input = raw.trim();
  const chainName = entry.chain.name;

  // A contract address: any token, even ones nobody has heard of.
  if (isAddress(input, { strict: false })) {
    const issue = addressIssue(input);
    if (issue) return { issue };
    const address = getAddress(input);
    const listed = (await tokenList()).find((t) => t.chainId === entry.chain.id && t.address.toLowerCase() === address.toLowerCase());
    return { token: { type: "erc20", address, symbol: listed?.symbol, decimals: listed?.decimals, trusted: !!listed } };
  }

  const symbol = input.toUpperCase();
  if (nativeAliases(entry).includes(symbol)) return { token: { type: "native" } };

  const known = TOKENS[entry.key]?.[symbol];
  if (known) return { token: { type: "erc20", address: known, symbol, trusted: true } };

  const found = (await tokenList()).find((t) => t.chainId === entry.chain.id && t.symbol.toUpperCase() === symbol);
  if (found) {
    return { token: { type: "erc20", address: getAddress(found.address), symbol: found.symbol, decimals: found.decimals, trusted: true } };
  }

  return {
    issue: `I couldn't find a token "${input}" on ${chainName}. If you have its contract address, send me that and I'll use it.`,
  };
}
