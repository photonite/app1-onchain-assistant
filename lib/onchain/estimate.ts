import { erc20Abi, getAddress, isAddressEqual, parseUnits } from "viem";
import type { EstimateCard, RiskFlag } from "../cards";
import { bestRoute, bestRouteForOutput, feeLabel, fmtRate, swapChainNames } from "./swap";
import { toChainInfo } from "./registry";
import { client, fmt, nativeToken, readErc20, UserInputError } from "./shared";
import type { ValidatedRequest } from "./validate";

// A swap worked out from live Uniswap V3 pool quotes, with no transaction prepared:
//   "pay":     how much of tokenOut you would receive for `amount` of tokenIn
//   "receive": how much of tokenIn you would need to pay to receive `amount` of tokenOut
export async function estimate(req: Extract<ValidatedRequest, { kind: "estimate" }>): Promise<EstimateCard> {
  const { chain, tokenIn: tin, tokenOut: tout, amount, mode } = req;
  const cfg = chain.swap;
  if (!cfg) {
    throw new UserInputError(`I can't estimate swaps on ${chain.chain.name} yet. Estimates work on ${swapChainNames().join(", ")}.`);
  }
  const c = client(chain);
  const [infoIn, infoOut] = await Promise.all([
    tin.type === "native" ? nativeToken(chain) : readErc20(c, chain, tin.address),
    tout.type === "native" ? nativeToken(chain) : readErc20(c, chain, tout.address),
  ]);
  const addrIn = tin.type === "native" ? cfg.wrappedNative : getAddress(infoIn.address!);
  const addrOut = tout.type === "native" ? cfg.wrappedNative : getAddress(infoOut.address!);
  if (isAddressEqual(addrIn, addrOut)) {
    throw new UserInputError(
      tin.type !== tout.type
        ? `${chain.chain.nativeCurrency.symbol} and its wrapped version are always worth the same (1:1).`
        : "Those are the same token, so there's nothing to compare.",
    );
  }
  const decimalsIn = infoIn.decimals ?? 18;
  const decimalsOut = infoOut.decimals ?? 18;
  const given = mode === "pay" ? infoIn : infoOut;
  if ((amount.split(".")[1] ?? "").length > (given.decimals ?? 18)) {
    throw new UserInputError(`${given.symbol} supports at most ${given.decimals ?? 18} decimal places.`);
  }

  let amountIn: bigint;
  let amountOut: bigint;
  let fees: number[];
  let tokens: `0x${string}`[];
  if (mode === "pay") {
    amountIn = parseUnits(amount, decimalsIn);
    const best = await bestRoute(c, chain, cfg, addrIn, addrOut, amountIn);
    if (!best) throw noRoute(infoIn.symbol, infoOut.symbol, chain.chain.name);
    amountOut = best.amountOut;
    ({ tokens, fees } = best.route);
  } else {
    amountOut = parseUnits(amount, decimalsOut);
    const best = await bestRouteForOutput(c, chain, cfg, addrIn, addrOut, amountOut);
    if (!best) throw noRoute(infoIn.symbol, infoOut.symbol, chain.chain.name);
    amountIn = best.amountIn;
    ({ tokens, fees } = best.route);
  }

  const middle = tokens.slice(1, -1);
  const mids = middle.length
    ? await Promise.all(middle.map((a) => c.readContract({ address: a, abi: erc20Abi, functionName: "symbol" }).catch(() => "?")))
    : [];
  const hops = [infoIn.symbol, ...mids, infoOut.symbol];
  const route = `${hops.join(" → ")} (${fees.map(feeLabel).join(" / ")} pool${fees.length > 1 ? "s" : ""})`;

  // How much worse this size's rate is than a tiny trade's, on the same route.
  const flags: RiskFlag[] = [];
  let priceImpact: string | undefined;
  const small = amountIn / BigInt(1000);
  if (small > BigInt(0)) {
    const tiny = await bestRoute(c, chain, cfg, addrIn, addrOut, small).catch(() => undefined);
    if (tiny && tiny.amountOut > BigInt(0)) {
      const diff = tiny.amountOut * amountIn - amountOut * small;
      const bps = diff > BigInt(0) ? Number((diff * BigInt(10000)) / (tiny.amountOut * amountIn)) : 0;
      priceImpact = `${(bps / 100).toFixed(2)}%`;
      if (bps >= 500) flags.push({ level: "high", label: "Very high price impact", detail: `A trade this size moves the pool price by about ${priceImpact}.` });
      else if (bps >= 100) flags.push({ level: "medium", label: "High price impact", detail: `A trade this size moves the pool price by about ${priceImpact}.` });
    }
  }
  const untrusted = [tin, tout].find((t) => t.type === "erc20" && !t.trusted);
  if (untrusted?.type === "erc20") {
    flags.push({ level: "medium", label: "Token not on a trusted list", detail: `${untrusted.address} isn't on the Uniswap token list. Make sure it's the real token.` });
  }

  const rateRaw = (amountOut * BigInt(10) ** BigInt(decimalsIn)) / amountIn;
  return {
    type: "estimate",
    chain: toChainInfo(chain),
    mode,
    tokenIn: infoIn,
    tokenOut: infoOut,
    amountIn: fmt(amountIn, decimalsIn),
    amountOut: fmt(amountOut, decimalsOut),
    rate: `1 ${infoIn.symbol} ≈ ${fmtRate(rateRaw, decimalsOut)} ${infoOut.symbol}`,
    route,
    priceImpact,
    flags,
  };
}

const noRoute = (a: string, b: string, chain: string) =>
  new UserInputError(`I couldn't find a Uniswap route between ${a} and ${b} on ${chain}. There may be no liquidity for this pair.`);

