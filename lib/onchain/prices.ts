import { getAddress, isAddressEqual, parseUnits, type Address } from "viem";
import type { PriceCard, TokenInfo } from "../cards";
import { bestRoute } from "./swap";
import { PRICE_FEEDS, TOKENS, toChainInfo, wrappedNativeOf, type ChainEntry } from "./registry";
import { client, nativeToken, readErc20, readFeed, UserInputError } from "./shared";
import type { ResolvedToken } from "./tokens";

// USD prices, best source first:
//   1. Chainlink feeds on Ethereum (ETH, BTC, LINK, USDC): the most authoritative.
//   2. An on-chain Uniswap V3 quote of one token into USDC on the token's chain.
//   3. DefiLlama's public price API, for chains/tokens without a usable Uniswap pool.

// Dollars and cents for ordinary prices; four significant digits for sub-dollar ones, so a price of
// $0.0000030 doesn't collapse to "$0.000003".
const usd = (n: number) =>
  n >= 1
    ? `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : `$${n.toLocaleString("en-US", { maximumSignificantDigits: 4 })}`;

// Multiply a price by the user's amount without floating-point surprises for ordinary sizes.
function total(price: number, amount?: string): { amount?: string; total?: string } {
  const n = amount ? Number(amount) : NaN;
  return Number.isFinite(n) && n > 0 ? { amount, total: usd(price * n) } : {};
}

const LLAMA_CHAIN: Record<string, string> = {
  ethereum: "ethereum", base: "base", optimism: "optimism", arbitrum: "arbitrum", polygon: "polygon",
  bsc: "bsc", avalanche: "avax", gnosis: "xdai", linea: "linea", scroll: "scroll",
};

async function llamaPrice(entry: ChainEntry, address: Address): Promise<{ price: number; at: number } | undefined> {
  const slug = LLAMA_CHAIN[entry.key] ?? `chain-${entry.chain.id}`;
  const key = `${slug}:${address}`;
  try {
    const res = await fetch(`https://coins.llama.fi/prices/current/${key}?searchWidth=4h`, { signal: AbortSignal.timeout(6000) });
    const data = (await res.json()) as { coins?: Record<string, { price?: number; timestamp?: number }> };
    const coin = data.coins?.[key];
    if (typeof coin?.price === "number" && coin.price > 0) return { price: coin.price, at: coin.timestamp ?? Math.floor(Date.now() / 1000) };
  } catch {
    // fall through: no price
  }
}

// The legacy form: just a symbol with a Chainlink feed (no chain named).
export async function chainlinkPrice(symbol: string, amount?: string): Promise<PriceCard> {
  const { decimals, answer, updatedAt } = await readFeed(symbol);
  const price = Number(answer) / 10 ** decimals;
  return {
    type: "price",
    symbol,
    usd: usd(price),
    updatedAt: new Date(updatedAt * 1000).toISOString(),
    source: "Chainlink price feed on Ethereum",
    ...total(price, amount),
  };
}

export async function tokenPrice(entry: ChainEntry, ref: ResolvedToken, amount?: string): Promise<PriceCard> {
  if (entry.chain.testnet) {
    throw new UserInputError(`${entry.chain.name} is a testnet: its coins and tokens have no market price.`);
  }
  const c = client(entry);
  const info: TokenInfo = ref.type === "native" ? nativeToken(entry) : await readErc20(c, entry, ref.address);
  const symbol = info.symbol;
  const base = { type: "price" as const, symbol, chain: toChainInfo(entry), token: info };

  // 1. Chainlink: native ETH anywhere, or the well-known token on its home chain.
  const feedSymbol = symbol.toUpperCase();
  const isEthNative = ref.type === "native" && entry.chain.nativeCurrency.symbol === "ETH";
  const isKnownToken =
    ref.type === "erc20" && PRICE_FEEDS[feedSymbol] && TOKENS[entry.key]?.[feedSymbol] && isAddressEqual(ref.address, TOKENS[entry.key][feedSymbol]);
  if ((isEthNative || (isKnownToken && entry.key === "ethereum")) && PRICE_FEEDS[isEthNative ? "ETH" : feedSymbol]) {
    const card = await chainlinkPrice(isEthNative ? "ETH" : feedSymbol, amount);
    return { ...card, ...base, source: "Chainlink price feed on Ethereum" };
  }

  // On-chain, the native coin trades as its wrapped token.
  const address = ref.type === "native" ? wrappedNativeOf(entry) : getAddress(ref.address);

  // 2. Uniswap: what one token fetches in USDC.
  const cfg = entry.swap;
  const stable = TOKENS[entry.key]?.USDC ?? cfg?.connectors[0];
  if (cfg && stable && address) {
    if (isAddressEqual(address, stable)) {
      return { ...base, usd: usd(1), updatedAt: new Date().toISOString(), source: `Stablecoin, pegged to $1 (${entry.chain.name})`, ...total(1, amount) };
    }
    try {
      const stableInfo = await readErc20(c, entry, stable);
      const decimals = info.decimals ?? 18;
      const stableDecimals = stableInfo.decimals ?? 6;
      // Quote one token; for very cheap tokens one token yields only a few units of the stablecoin
      // (too coarse), so quote 1,000 and then 1,000,000 tokens until the answer has enough digits.
      const enough = BigInt(10) ** BigInt(Math.max(stableDecimals - 1, 0)); // about $0.10 of precision
      let quote: Awaited<ReturnType<typeof bestRoute>>;
      let scale = 1;
      for (const s of [1, 1_000, 1_000_000]) {
        quote = await bestRoute(c, entry, cfg, address, stable, parseUnits(String(s), decimals));
        scale = s;
        if (!quote || quote.amountOut === BigInt(0) || quote.amountOut >= enough) break;
      }
      if (quote && quote.amountOut > BigInt(0)) {
        const price = Number(quote.amountOut) / 10 ** stableDecimals / scale;
        return {
          ...base,
          usd: usd(price),
          updatedAt: new Date().toISOString(),
          source: `Uniswap V3 pool quote${scale > 1 ? ` (${scale.toLocaleString("en-US")} ${symbol} → ${stableInfo.symbol})` : ` (1 ${symbol} → ${stableInfo.symbol})`} on ${entry.chain.name}`,
          ...total(price, amount),
        };
      }
    } catch {
      // no usable pool: try the price API
    }
  }

  // 3. DefiLlama
  if (address) {
    const found = await llamaPrice(entry, address);
    if (found) {
      return {
        ...base,
        usd: usd(found.price),
        updatedAt: new Date(found.at * 1000).toISOString(),
        source: `DefiLlama price API (${entry.chain.name})`,
        ...total(found.price, amount),
      };
    }
  }

  throw new UserInputError(`I couldn't find a price for ${symbol} on ${entry.chain.name}. It may have no liquidity or listing there.`);
}
