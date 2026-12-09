import { encodePacked, erc20Abi, formatUnits, getAddress, isAddressEqual, parseUnits, type Address, type Hex, type PublicClient } from "viem";
import type { RiskFlag, SwapCard } from "../cards";
import { SWAP_CHAINS, toChainInfo, type ChainEntry, type SwapConfig } from "./registry";
import { client, fmt, makeFee, nativeToken, readErc20, UserInputError } from "./shared";
import type { ValidatedRequest } from "./validate";

// Quotes come straight from Uniswap V3's on-chain QuoterV2 (no third-party API).
// Declared `view` so they can be batched with multicall; the contract simulates
// the swap internally and returns the result.
const quoterAbi = [
  {
    type: "function",
    name: "quoteExactInputSingle",
    stateMutability: "view",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "amountIn", type: "uint256" },
          { name: "fee", type: "uint24" },
          { name: "sqrtPriceLimitX96", type: "uint160" },
        ],
      },
    ],
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "sqrtPriceX96After", type: "uint160" },
      { name: "initializedTicksCrossed", type: "uint32" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "quoteExactInput",
    stateMutability: "view",
    inputs: [
      { name: "path", type: "bytes" },
      { name: "amountIn", type: "uint256" },
    ],
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "sqrtPriceX96AfterList", type: "uint160[]" },
      { name: "initializedTicksCrossedList", type: "uint32[]" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "quoteExactOutputSingle",
    stateMutability: "view",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "tokenIn", type: "address" },
          { name: "tokenOut", type: "address" },
          { name: "amount", type: "uint256" },
          { name: "fee", type: "uint24" },
          { name: "sqrtPriceLimitX96", type: "uint160" },
        ],
      },
    ],
    outputs: [
      { name: "amountIn", type: "uint256" },
      { name: "sqrtPriceX96After", type: "uint160" },
      { name: "initializedTicksCrossed", type: "uint32" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
  {
    type: "function",
    name: "quoteExactOutput",
    stateMutability: "view",
    inputs: [
      { name: "path", type: "bytes" },
      { name: "amountOut", type: "uint256" },
    ],
    outputs: [
      { name: "amountIn", type: "uint256" },
      { name: "sqrtPriceX96AfterList", type: "uint160[]" },
      { name: "initializedTicksCrossedList", type: "uint32[]" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
] as const;

export const SLIPPAGE_BPS = 50; // 0.5%

// The least the swap may pay out: the quote minus the slippage allowance. The router enforces it on-chain.
export const minimumOut = (quotedOut: bigint) => (quotedOut * BigInt(10000 - SLIPPAGE_BPS)) / BigInt(10000);
const GAS_OVERHEAD = BigInt(80000); // router + token transfers on top of the pools' gas

export type Route = { tokens: Address[]; fees: number[] };
type Quote = { route: Route; amountOut: bigint; gas: bigint };

// BNB Chain's Uniswap V3 uses a 0.25% tier where other chains use 0.3%.
const feeTiers = (entry: ChainEntry) => (entry.key === "bsc" ? [100, 500, 2500, 10000] : [100, 500, 3000, 10000]);
// Readable exchange rate: fewer decimals for bigger numbers.
export function fmtRate(raw: bigint, decimals: number): string {
  const n = Number(formatUnits(raw, decimals));
  return n.toLocaleString("en-US", { maximumFractionDigits: n >= 1000 ? 2 : n >= 1 ? 4 : 8 });
}
export const feeLabel = (fee: number) => `${fee / 10000}%`;

export function packedPath(route: Route): Hex {
  const types: ("address" | "uint24")[] = [];
  const values: (Address | number)[] = [];
  route.tokens.forEach((token, i) => {
    types.push("address");
    values.push(token);
    if (i < route.fees.length) {
      types.push("uint24");
      values.push(route.fees[i]);
    }
  });
  return encodePacked(types, values as never);
}

function quoteCall(quoter: Address, route: Route, amountIn: bigint) {
  return route.fees.length === 1
    ? ({
        address: quoter,
        abi: quoterAbi,
        functionName: "quoteExactInputSingle",
        args: [{ tokenIn: route.tokens[0], tokenOut: route.tokens[1], amountIn, fee: route.fees[0], sqrtPriceLimitX96: BigInt(0) }],
      } as const)
    : ({ address: quoter, abi: quoterAbi, functionName: "quoteExactInput", args: [packedPath(route), amountIn] } as const);
}

async function quoteAll(c: PublicClient, cfg: SwapConfig, routes: Route[], amountIn: bigint): Promise<Quote[]> {
  const results = await c.multicall({ contracts: routes.map((r) => quoteCall(cfg.quoter, r, amountIn)), allowFailure: true });
  const quotes: Quote[] = [];
  results.forEach((res, i) => {
    if (res.status !== "success") return; // no pool / no liquidity on this path
    const out = res.result as readonly unknown[];
    quotes.push({ route: routes[i], amountOut: out[0] as bigint, gas: out[3] as bigint });
  });
  return quotes;
}

// Best direct pool or two-hop route (through the wrapped native token or a stablecoin).
export async function bestRoute(c: PublicClient, entry: ChainEntry, cfg: SwapConfig, tokenIn: Address, tokenOut: Address, amountIn: bigint) {
  const fees = feeTiers(entry);
  const routes: Route[] = fees.map((f) => ({ tokens: [tokenIn, tokenOut], fees: [f] }));
  const connectors = [cfg.wrappedNative, ...cfg.connectors].filter(
    (m, i, all) => all.findIndex((x) => isAddressEqual(x, m)) === i && !isAddressEqual(m, tokenIn) && !isAddressEqual(m, tokenOut),
  );
  for (const mid of connectors) {
    for (const f1 of fees) for (const f2 of fees) routes.push({ tokens: [tokenIn, mid, tokenOut], fees: [f1, f2] });
  }
  const quotes = await quoteAll(c, cfg, routes, amountIn);
  return quotes.reduce<Quote | undefined>((best, q) => (!best || q.amountOut > best.amountOut ? q : best), undefined);
}

// Exact-output quotes: how much of `tokenIn` is needed to receive `amountOut` of `tokenOut`.
// Routes are the same candidates as for exact-input; the contract wants their paths reversed.
export async function bestRouteForOutput(c: PublicClient, entry: ChainEntry, cfg: SwapConfig, tokenIn: Address, tokenOut: Address, amountOut: bigint) {
  const fees = feeTiers(entry);
  const routes: Route[] = fees.map((f) => ({ tokens: [tokenIn, tokenOut], fees: [f] }));
  const connectors = [cfg.wrappedNative, ...cfg.connectors].filter(
    (m, i, all) => all.findIndex((x) => isAddressEqual(x, m)) === i && !isAddressEqual(m, tokenIn) && !isAddressEqual(m, tokenOut),
  );
  for (const mid of connectors) {
    for (const f1 of fees) for (const f2 of fees) routes.push({ tokens: [tokenIn, mid, tokenOut], fees: [f1, f2] });
  }
  const calls = routes.map((r) => {
    const reversed: Route = { tokens: [...r.tokens].reverse(), fees: [...r.fees].reverse() };
    return r.fees.length === 1
      ? ({
          address: cfg.quoter,
          abi: quoterAbi,
          functionName: "quoteExactOutputSingle",
          args: [{ tokenIn: r.tokens[0], tokenOut: r.tokens[1], amount: amountOut, fee: r.fees[0], sqrtPriceLimitX96: BigInt(0) }],
        } as const)
      : ({ address: cfg.quoter, abi: quoterAbi, functionName: "quoteExactOutput", args: [packedPath(reversed), amountOut] } as const);
  });
  const results = await c.multicall({ contracts: calls, allowFailure: true });
  let best: { route: Route; amountIn: bigint } | undefined;
  results.forEach((res, i) => {
    if (res.status !== "success") return;
    const amountIn = (res.result as readonly unknown[])[0] as bigint;
    if (amountIn > BigInt(0) && (!best || amountIn < best.amountIn)) best = { route: routes[i], amountIn };
  });
  return best;
}

export function swapChainNames(): string[] {
  return SWAP_CHAINS.map((e) => e.chain.name);
}

export async function swap(req: Extract<ValidatedRequest, { kind: "swap" }>): Promise<SwapCard> {
  const { chain, tokenIn: tin, tokenOut: tout, amount } = req;
  const cfg = chain.swap;
  if (!cfg) {
    throw new UserInputError(`I can't swap on ${chain.chain.name} yet. Swaps work on ${swapChainNames().join(", ")}.`);
  }
  const c = client(chain);
  const nativeIn = tin.type === "native";
  const nativeOut = tout.type === "native";
  const [infoIn, infoOut] = await Promise.all([
    tin.type === "native" ? nativeToken(chain) : readErc20(c, chain, tin.address),
    tout.type === "native" ? nativeToken(chain) : readErc20(c, chain, tout.address),
  ]);
  // On-chain, the native coin trades as its wrapped token.
  const addrIn = nativeIn ? cfg.wrappedNative : getAddress(infoIn.address!);
  const addrOut = nativeOut ? cfg.wrappedNative : getAddress(infoOut.address!);
  if (isAddressEqual(addrIn, addrOut)) {
    throw new UserInputError(
      nativeIn !== nativeOut
        ? `${chain.chain.nativeCurrency.symbol} and its wrapped version are the same value. That's a wrap/unwrap, not a swap.`
        : "Those are the same token, so there's nothing to swap.",
    );
  }

  const decimalsIn = infoIn.decimals ?? 18;
  const decimalsOut = infoOut.decimals ?? 18;
  if ((amount.split(".")[1] ?? "").length > decimalsIn) {
    throw new UserInputError(`${infoIn.symbol} supports at most ${decimalsIn} decimal places.`);
  }
  const amountIn = parseUnits(amount, decimalsIn);

  const best = await bestRoute(c, chain, cfg, addrIn, addrOut, amountIn);
  if (!best) {
    throw new UserInputError(
      `I couldn't find a Uniswap route to swap ${infoIn.symbol} for ${infoOut.symbol} on ${chain.chain.name}. There may be no liquidity for this pair.`,
    );
  }

  const minOut = minimumOut(best.amountOut);

  // Price impact: how much worse the full-size rate is than the rate for a tiny trade on the same route.
  let priceImpact: string | undefined;
  let impactBps = 0;
  const small = amountIn / BigInt(1000);
  if (small > BigInt(0)) {
    const [q] = await quoteAll(c, cfg, [best.route], small);
    if (q && q.amountOut > BigInt(0)) {
      const diff = q.amountOut * amountIn - best.amountOut * small;
      if (diff > BigInt(0)) impactBps = Number((diff * BigInt(10000)) / (q.amountOut * amountIn));
      priceImpact = `${(impactBps / 100).toFixed(2)}%`;
    }
  }

  // Describe the route with real symbols for the intermediate tokens.
  const middle = best.route.tokens.slice(1, -1);
  const midSymbols = middle.length
    ? await Promise.all(middle.map((a) => c.readContract({ address: a, abi: erc20Abi, functionName: "symbol" }).catch(() => "?")))
    : [];
  const hops = [infoIn.symbol, ...midSymbols, infoOut.symbol].join(" → ");
  const route = `${hops} (${best.route.fees.map(feeLabel).join(" / ")} pool${best.route.fees.length > 1 ? "s" : ""})`;

  const flags: RiskFlag[] = [];
  const untrusted = [tin, tout].find((t) => t.type === "erc20" && !t.trusted);
  if (untrusted?.type === "erc20") {
    flags.push({
      level: "medium",
      label: "Token not on a trusted list",
      detail: `${untrusted.address} isn't on the Uniswap token list. Make sure it's the real token before swapping.`,
    });
  }
  if (impactBps >= 500) {
    flags.push({ level: "high", label: "Very high price impact", detail: `This trade moves the pool price by about ${priceImpact}. Consider a smaller amount.` });
  } else if (impactBps >= 100) {
    flags.push({ level: "medium", label: "High price impact", detail: `This trade moves the pool price by about ${priceImpact}.` });
  }

  const gasPrice = await c.getGasPrice();
  const rateRaw = (best.amountOut * BigInt(10) ** BigInt(decimalsIn)) / amountIn;

  return {
    type: "swap",
    chain: toChainInfo(chain),
    tokenIn: infoIn,
    tokenOut: infoOut,
    amountIn: amount,
    amountOut: fmt(best.amountOut, decimalsOut),
    minOut: fmt(minOut, decimalsOut),
    slippage: `${SLIPPAGE_BPS / 100}%`,
    rate: `1 ${infoIn.symbol} = ${fmtRate(rateRaw, decimalsOut)} ${infoOut.symbol}`,
    route,
    priceImpact,
    fee: await makeFee((best.gas + GAS_OVERHEAD) * gasPrice, chain, true),
    flags,
    exec: {
      router: cfg.router,
      wrappedNative: cfg.wrappedNative,
      tokenIn: addrIn,
      tokenOut: addrOut,
      kind: best.route.fees.length === 1 ? "single" : "multi",
      fee: best.route.fees.length === 1 ? best.route.fees[0] : undefined,
      path: best.route.fees.length === 1 ? undefined : packedPath(best.route),
      amountInRaw: amountIn.toString(),
      minOutRaw: minOut.toString(),
      nativeIn,
      nativeOut,
    },
  };
}
