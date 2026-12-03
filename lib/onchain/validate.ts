import { getAddress, isAddressEqual, type Address, type Hash } from "viem";
import type { ExtractedIntent } from "../extract-intent";
import { resolveAnyChain } from "./chains-server";
import { looksLikeName, resolveName } from "./ens";
import { CHAINS, PRICE_FEEDS, SUPPORTED_CHAINS, wrappedNativeOf, type ChainEntry } from "./registry";
import { UserInputError } from "./shared";
import { addressIssue, resolveToken, type ResolvedToken } from "./tokens";

export { UserInputError };

export type TokenRef = ResolvedToken | { type: "all" }; // "all": native + well-known tokens

export type ValidatedRequest =
  | { kind: "balance"; chain: ChainEntry; address: Address; name?: string; token: TokenRef }
  | { kind: "name"; name?: string; address?: Address }
  | { kind: "tx"; chain: ChainEntry; hash: Hash }
  // With `token`+`chain`: any token's price on that chain; without: a Chainlink-feed symbol (ETH, BTC...).
  | { kind: "price"; symbol: string; chain?: ChainEntry; token?: ResolvedToken; amount?: string }
  | { kind: "estimate"; chain: ChainEntry; tokenIn: ResolvedToken; tokenOut: ResolvedToken; amount: string; mode: "pay" | "receive" }
  | { kind: "transfer"; chain: ChainEntry; to: Address; toName?: string; amount: string; token: ResolvedToken }
  | { kind: "swap"; chain: ChainEntry; tokenIn: ResolvedToken; tokenOut: ResolvedToken; amount: string }
  | { kind: "wrap"; chain: ChainEntry; mode: "wrap" | "unwrap"; amount: string }
  | { kind: "switch"; chain: ChainEntry };

export type Validation = {
  issues: string[]; // problems with the user's input; block any query
  request?: ValidatedRequest; // safe to run
  note?: string; // valid input, but no on-chain lookup exists for it
};

const TX_HASH = /^0x[a-fA-F0-9]{64}$/;
const AMOUNT = /^\d+(\.\d+)?$/;

function parseAmount(raw: string | undefined): { amount?: string; issue?: string } {
  if (!raw) return { issue: "How much should I use?" };
  const amount = raw.replaceAll(",", "").trim();
  return AMOUNT.test(amount) && Number(amount) > 0
    ? { amount }
    : { issue: `"${raw}" isn't a valid amount. Use a positive number like 0.5.` };
}

export async function validateExtraction(e: ExtractedIntent): Promise<Validation> {
  const issues: string[] = [];

  // The model sometimes puts a transaction hash in the address field.
  let { address, txHash } = e;
  if (address && TX_HASH.test(address) && !txHash) {
    txHash = address;
    address = undefined;
  }
  // For transfers the destination goes in `recipient`; tolerate it landing in `address`.
  let recipient = e.recipient;
  if (e.intent === "transfer" && !recipient && address) {
    recipient = address;
    address = undefined;
  }

  // Looking up a name (or an address's name) needs nothing else.
  if (e.intent === "name_lookup") {
    const name = e.name ?? (address && looksLikeName(address) ? address : undefined);
    if (name) return { issues, request: { kind: "name", name } };
    if (address) {
      const issue = addressIssue(address);
      return issue ? { issues: [issue] } : { issues, request: { kind: "name", address: getAddress(address) } };
    }
    return { issues: ["Give me an ENS name (like vitalik.eth) or an address to look up."] };
  }

  // ENS names stand in for addresses: resolve them now, and keep the name to show alongside.
  const names: { address?: string; recipient?: string } = {};
  for (const field of ["address", "recipient"] as const) {
    const value = field === "address" ? address : recipient;
    if (!value || !looksLikeName(value)) continue;
    try {
      const resolved = await resolveName(value);
      names[field] = resolved.name;
      if (field === "address") address = resolved.address;
      else recipient = resolved.address;
    } catch (error) {
      issues.push(error instanceof UserInputError ? error.message : "I couldn't resolve that name right now. Please try again.");
    }
  }

  for (const a of [address, recipient]) {
    const issue = a && addressIssue(a);
    if (issue) issues.push(issue);
  }
  if (txHash && !TX_HASH.test(txHash)) {
    issues.push(`"${txHash}" isn't a valid transaction hash (expected 0x followed by 64 hex characters).`);
  }

  let chain: ChainEntry | undefined;
  if (e.chain) {
    chain = resolveAnyChain(e.chain);
    if (!chain) {
      issues.push(
        `I don't recognise the chain "${e.chain}". Tell me its name or chain ID. Popular chains: ${SUPPORTED_CHAINS.join(", ")}.`,
      );
    }
  }
  if (issues.length) return { issues };

  const needChain = (): ChainEntry | undefined => {
    if (!chain) issues.push(`Which chain should I use? Popular chains: ${SUPPORTED_CHAINS.join(", ")}, or name any other chain or its chain ID.`);
    return chain;
  };
  // Resolve a token the user named; collects an issue if it can't be found.
  const token = async (c: ChainEntry, raw: string): Promise<ResolvedToken | undefined> => {
    const r = await resolveToken(c, raw);
    if (r.issue || !r.token) issues.push(r.issue ?? "Unknown token.");
    return r.token;
  };

  if (e.intent === "switch_chain") {
    const c = needChain();
    return c ? { issues, request: { kind: "switch", chain: c } } : { issues };
  }

  if (e.intent === "check_balance") {
    if (!address) return { issues: ["Please provide the wallet address to check."] };
    const c = needChain();
    if (!c) return { issues };
    let ref: TokenRef = { type: "all" };
    if (e.token) {
      const t = await token(c, e.token);
      if (!t) return { issues };
      ref = t;
    }
    return { issues, request: { kind: "balance", chain: c, address: getAddress(address), name: names.address, token: ref } };
  }

  if (e.intent === "tx_status") {
    if (!txHash) return { issues: ["Please provide the transaction hash to look up."] };
    const c = needChain();
    return c ? { issues, request: { kind: "tx", chain: c, hash: txHash as Hash } } : { issues };
  }

  if (e.intent === "token_price") {
    if (!e.token) return { issues: ["Which token's price do you want?"] };
    // Optional quantity: "how much is 2 ETH worth".
    let amount: string | undefined;
    if (e.amount) {
      const parsed = parseAmount(e.amount);
      if (!parsed.amount) return { issues: [parsed.issue!] };
      amount = parsed.amount;
    }
    const symbol = e.token.trim().toUpperCase();
    // A well-known symbol (ETH, BTC, LINK, USDC) with no chain named, or that doesn't exist on the
    // named chain (BTC on Base): the Chainlink feed.
    const feedOnly = { issues, request: { kind: "price", symbol, amount } } as const;
    if (PRICE_FEEDS[symbol] && !chain) return feedOnly;
    // Any other token: price it on the named chain (Ethereum when none is named).
    const c = chain ?? CHAINS.ethereum;
    if (PRICE_FEEDS[symbol]) {
      const found = await resolveToken(c, e.token);
      return found.token ? { issues, request: { kind: "price", symbol, chain: c, token: found.token, amount } } : feedOnly;
    }
    const t = await token(c, e.token);
    if (!t) return { issues };
    return { issues, request: { kind: "price", symbol, chain: c, token: t, amount } };
  }

  if (e.intent === "estimate_swap") {
    if (!e.token) return { issues: ["Which token would you pay with?"] };
    if (!e.toToken) return { issues: ["Which token would you receive?"] };
    const { amount, issue } = parseAmount(e.amount);
    if (!amount) return { issues: [issue!] };
    const c = needChain();
    if (!c) return { issues };
    const [tokenIn, tokenOut] = await Promise.all([token(c, e.token), token(c, e.toToken)]);
    if (!tokenIn || !tokenOut) return { issues };
    return { issues, request: { kind: "estimate", chain: c, tokenIn, tokenOut, amount, mode: e.amountIs === "receive" ? "receive" : "pay" } };
  }

  if (e.intent === "transfer") {
    if (!recipient) return { issues: ["Who should receive the transfer? Please give a recipient address."] };
    const { amount, issue } = parseAmount(e.amount);
    if (!amount) return { issues: [issue!] };
    if (!e.token) return { issues: ["Which token should I send?"] };
    const c = needChain();
    if (!c) return { issues };
    const t = await token(c, e.token);
    return t ? { issues, request: { kind: "transfer", chain: c, to: getAddress(recipient), toName: names.recipient, amount, token: t } } : { issues };
  }

  if (e.intent === "wrap" || e.intent === "unwrap") {
    const { amount, issue } = parseAmount(e.amount);
    if (!amount) return { issues: [issue!] };
    const c = needChain();
    if (!c) return { issues };
    if (!wrappedNativeOf(c)) {
      return { issues: [`I don't know the wrapped version of ${c.chain.nativeCurrency.symbol} on ${c.chain.name} yet, so I can't wrap or unwrap there.`] };
    }
    return { issues, request: { kind: "wrap", chain: c, mode: e.intent, amount } };
  }

  if (e.intent === "swap") {
    if (!e.token) return { issues: ["Which token do you want to swap from?"] };
    if (!e.toToken) return { issues: ["Which token do you want to swap to?"] };
    const { amount, issue } = parseAmount(e.amount);
    if (!amount) return { issues: [issue!] };
    const c = needChain();
    if (!c) return { issues };
    const [tokenIn, tokenOut] = await Promise.all([token(c, e.token), token(c, e.toToken)]);
    if (!tokenIn || !tokenOut) return { issues };
    // Swapping a native coin for its own wrapped token (or back) is a wrap/unwrap, not a swap.
    const wrapped = wrappedNativeOf(c);
    if (wrapped) {
      if (tokenIn.type === "native" && tokenOut.type === "erc20" && isAddressEqual(tokenOut.address, wrapped)) {
        return { issues, request: { kind: "wrap", chain: c, mode: "wrap", amount } };
      }
      if (tokenIn.type === "erc20" && tokenOut.type === "native" && isAddressEqual(tokenIn.address, wrapped)) {
        return { issues, request: { kind: "wrap", chain: c, mode: "unwrap", amount } };
      }
    }
    return { issues, request: { kind: "swap", chain: c, tokenIn, tokenOut, amount } };
  }

  return { issues };
}
