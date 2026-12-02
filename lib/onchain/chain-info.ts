import { defineChain, type Chain } from "viem";
import type { ChainInfo } from "../cards";
import { CHAINS, toChainInfo } from "./registry";

// Rebuild a viem chain from the serializable description (works for any chain).
export function toViemChain(info: ChainInfo): Chain {
  return defineChain({
    id: info.id,
    name: info.name,
    nativeCurrency: { name: info.nativeName, symbol: info.nativeSymbol, decimals: info.nativeDecimals },
    rpcUrls: { default: { http: [info.rpc] } },
    blockExplorers: info.explorer ? { default: { name: info.explorerName, url: info.explorer } } : undefined,
  });
}

// Cards saved before ChainInfo grew (rpc, native currency details, explorer name)
// lack those fields. Fill them in from the popular-chain registry when possible.
export function completeChainInfo(info: ChainInfo): ChainInfo {
  if (info.rpc && info.nativeName && info.explorerName) return info;
  const entry = CHAINS[info.key];
  return entry ? { ...toChainInfo(entry), ...info, ...Object.fromEntries(Object.entries(toChainInfo(entry)).filter(([k]) => !(info as Record<string, unknown>)[k])) } : info;
}
