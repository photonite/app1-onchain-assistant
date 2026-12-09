import { createPublicClient, erc20Abi, formatUnits, http, parseUnits, type Address, type PublicClient } from "viem";
import type { SwapCard, TokenInfo, TransferCard, WrapCard } from "./cards";
import { toViemChain } from "./onchain/chain-info";

// Balance checks shared by the browser (card warning, pre-send guard, simulation)
// and the server (so the written reply knows whether the wallet can afford an action).

type ActionCard = TransferCard | SwapCard | WrapCard;
type Spend = { token: TokenInfo; raw: bigint };

export const trim = (value: bigint, decimals: number) => {
  const [int, frac = ""] = formatUnits(value, decimals).split(".");
  const t = frac.slice(0, 8).replace(/0+$/, "");
  return t ? `${int}.${t}` : int;
};

// What a card takes out of the user's wallet (besides the network fee).
export function spendOf(card: ActionCard): Spend {
  const native: TokenInfo = { symbol: card.chain.nativeSymbol, decimals: card.chain.nativeDecimals };
  if (card.type === "transfer") {
    const token = card.token.address ? card.token : { ...card.token, decimals: card.chain.nativeDecimals };
    return { token, raw: parseUnits(card.amount, token.decimals ?? 18) };
  }
  if (card.type === "swap") {
    const ex = card.exec;
    return { token: ex.nativeIn ? native : { ...card.tokenIn, address: ex.tokenIn }, raw: BigInt(ex.amountInRaw) };
  }
  return { token: card.mode === "wrap" ? native : { ...card.tokenIn, address: card.exec.contract }, raw: BigInt(card.exec.amountRaw) };
}

export type FundsCheck = {
  problem?: string; // user-facing explanation when the wallet can't afford the action
  summary: string; // one line of facts about the balances, for the assistant
};

// Does `account` hold enough for this card's amount plus its estimated network fee?
// Returns undefined if balances can't be read: that never blocks the user.
export async function checkFunds(card: ActionCard, account: Address): Promise<FundsCheck | undefined> {
  try {
    const pub = createPublicClient({ chain: toViemChain(card.chain), transport: http(card.chain.rpc) }) as PublicClient;
    const { token, raw } = spendOf(card);
    const nativeSymbol = card.chain.nativeSymbol;
    const nativeDecimals = card.chain.nativeDecimals;
    let fee = BigInt(0);
    try {
      if (card.fee) fee = parseUnits(card.fee.amount, nativeDecimals);
    } catch {
      // unparseable estimate: skip the fee margin
    }
    const feeText = fee > BigInt(0) ? ` (plus about ${trim(fee, nativeDecimals)} ${nativeSymbol} for network fees)` : "";
    const decimals = token.decimals ?? 18;

    const [native, tokenBalance] = await Promise.all([
      pub.getBalance({ address: account }),
      token.address
        ? pub.readContract({ address: token.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [account] })
        : undefined,
    ]);
    const held = token.address
      ? `${trim(tokenBalance as bigint, decimals)} ${token.symbol} and ${trim(native, nativeDecimals)} ${nativeSymbol}`
      : `${trim(native, nativeDecimals)} ${nativeSymbol}`;
    const needs = `${trim(raw, decimals)} ${token.symbol}${feeText}`;
    const facts = `On ${card.chain.name}, the connected wallet holds ${held}; this action needs ${needs}.`;

    let problem: string | undefined;
    if (token.address && (tokenBalance as bigint) < raw) {
      problem = `Insufficient ${token.symbol}: you have ${trim(tokenBalance as bigint, decimals)} but this needs ${trim(raw, decimals)}.`;
    } else {
      const nativeSpend = token.address ? BigInt(0) : raw;
      if (native < nativeSpend) {
        problem = `Insufficient ${nativeSymbol}: you have ${trim(native, nativeDecimals)} but this needs ${trim(nativeSpend, nativeDecimals)}${feeText}.`;
      } else if (native < nativeSpend + fee) {
        problem =
          nativeSpend > BigInt(0)
            ? `Not enough ${nativeSymbol} left for network fees: you have ${trim(native, nativeDecimals)}, and this needs ${trim(nativeSpend, nativeDecimals)}${feeText}.`
            : `Not enough ${nativeSymbol} for network fees: you have ${trim(native, nativeDecimals)} and need about ${trim(fee, nativeDecimals)}.`;
      }
    }
    return { problem, summary: problem ? `${facts} The wallet CANNOT afford it: ${problem}` : `${facts} The balance is sufficient.` };
  } catch {
    return undefined; // can't read balances right now: let the wallet decide
  }
}

export async function fundsProblem(card: ActionCard, account: Address): Promise<string | undefined> {
  return (await checkFunds(card, account))?.problem;
}
