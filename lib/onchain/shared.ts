import { createPublicClient, erc20Abi, formatEther, formatUnits, getAddress, http, parseAbi, type Address, type PublicClient } from "viem";
import type { Fee, TokenInfo } from "../cards";
import { CHAINS, iconBase, PRICE_FEEDS, type ChainEntry } from "./registry";

// Thrown when the (already format-checked) input fails a deeper check.
export class UserInputError extends Error {}

export function client(entry: ChainEntry): PublicClient {
  // Optional override, e.g. RPC_URL_BASE=https://... or RPC_URL_CHAIN_250=https://...
  const url = process.env[`RPC_URL_${entry.key.toUpperCase().replace(/-/g, "_")}`] ?? entry.rpc;
  return createPublicClient({ chain: entry.chain, transport: http(url) }) as PublicClient;
}

// Human-friendly decimal string, trimmed to 8 decimal places.
export function fmt(value: bigint, decimals: number): string {
  const [int, frac = ""] = formatUnits(value, decimals).split(".");
  const trimmed = frac.slice(0, 8).replace(/0+$/, "");
  return trimmed ? `${int}.${trimmed}` : int;
}

export function nativeToken(entry: ChainEntry): TokenInfo {
  const { symbol, decimals } = entry.chain.nativeCurrency;
  const folder = symbol === "ETH" ? "ethereum" : entry.iconFolder;
  return { symbol, decimals, icon: folder ? `${iconBase}/${folder}/info/logo.png` : undefined };
}

export function erc20Token(entry: ChainEntry, address: Address, symbol: string, decimals: number): TokenInfo {
  const checksummed = getAddress(address);
  return {
    symbol,
    decimals,
    address: checksummed,
    icon: entry.iconFolder ? `${iconBase}/${entry.iconFolder}/assets/${checksummed}/logo.png` : undefined,
  };
}

export async function readErc20(c: PublicClient, entry: ChainEntry, address: Address): Promise<TokenInfo> {
  const contract = { address, abi: erc20Abi } as const;
  try {
    const [symbol, decimals] = await Promise.all([
      c.readContract({ ...contract, functionName: "symbol" }),
      c.readContract({ ...contract, functionName: "decimals" }),
    ]);
    return erc20Token(entry, address, symbol, decimals);
  } catch {
    throw new UserInputError(`${address} doesn't look like an ERC-20 token contract on ${entry.chain.name}.`);
  }
}

const feedAbi = parseAbi([
  "function decimals() view returns (uint8)",
  "function latestRoundData() view returns (uint80, int256 answer, uint256 updatedAt0, uint256 updatedAt, uint80)",
]);

export async function readFeed(symbol: string) {
  const c = client(CHAINS.ethereum);
  const feed = { address: PRICE_FEEDS[symbol] as Address, abi: feedAbi } as const;
  const [decimals, round] = await Promise.all([
    c.readContract({ ...feed, functionName: "decimals" }),
    c.readContract({ ...feed, functionName: "latestRoundData" }),
  ]);
  return { decimals, answer: round[1], updatedAt: Number(round[3]) };
}

// Build a Fee, with a USD estimate when the chain's native coin is ETH (never on testnets, where coins have no value).
export async function makeFee(wei: bigint, entry: ChainEntry, estimated = false): Promise<Fee> {
  const { symbol, decimals } = entry.chain.nativeCurrency;
  const fee: Fee = { amount: fmt(wei, decimals), symbol, estimated };
  if (symbol === "ETH" && !entry.chain.testnet) {
    try {
      const { decimals: feedDecimals, answer } = await readFeed("ETH");
      const usd = Number(formatEther(wei)) * (Number(answer) / 10 ** feedDecimals);
      fee.usd = `$${usd < 0.01 ? "<0.01" : usd.toFixed(2)}`;
    } catch {
      // USD value is optional
    }
  }
  return fee;
}
