import {
  createPublicClient,
  createWalletClient,
  custom,
  encodeFunctionData,
  erc20Abi,
  formatUnits,
  getAddress,
  http,
  parseAbi,
  parseUnits,
  type Address,
  type Hash,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";
import type { Config } from "wagmi";
import { getConnection } from "wagmi/actions";
import type { BalanceChange, ChainInfo, SwapCard, TokenInfo, TransferCard, WrapCard } from "./cards";
import { toViemChain } from "./onchain/chain-info";

type Eip1193 = { request(args: { method: string; params?: unknown[] }): Promise<unknown> };

// How a long-running action reports back to the UI.
export type Settled = { changes: BalanceChange[]; feePaid: { amount: string; symbol: string } };

export type Progress = {
  // The wallet is about to ask the user to confirm something.
  prompt: (label: string) => void;
  // A transaction was sent; we're waiting for it to be mined.
  // `final`: this is the transfer/swap itself (false for a token approval before it).
  submitted: (hash: string, trackLabel: string, busyLabel: string, final: boolean) => void;
  // The main transaction was mined: what it did to the user's balances and what it cost.
  settled: (result: Settled) => void;
};

async function connectedProvider(config: Config): Promise<{ provider: Eip1193; account: Address }> {
  const conn = getConnection(config);
  if (!conn.connector || !conn.address) throw new Error("Connect your wallet first.");
  return { provider: (await conn.connector.getProvider()) as Eip1193, account: conn.address };
}

// Switch the wallet to `info`'s network, adding the chain to the wallet if it doesn't know it.
async function switchProviderChain(provider: Eip1193, info: ChainInfo) {
  const chainId = `0x${info.id.toString(16)}`;
  const current = (await provider.request({ method: "eth_chainId" })) as string;
  if (parseInt(current, 16) === info.id) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (e) {
    const err = e as { code?: number; message?: string };
    // 4902: the wallet doesn't know this chain yet, so offer to add it.
    if (err.code !== 4902 && !/unrecognized chain|not been added|unknown chain/i.test(err.message ?? "")) throw e;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: info.name,
          nativeCurrency: { name: info.nativeName, symbol: info.nativeSymbol, decimals: info.nativeDecimals },
          rpcUrls: [info.rpc],
          blockExplorerUrls: info.explorer ? [info.explorer] : undefined,
        },
      ],
    });
  }
}

export async function switchWalletChain(config: Config, info: ChainInfo) {
  const { provider } = await connectedProvider(config);
  await switchProviderChain(provider, info);
}

async function session(config: Config, info: ChainInfo) {
  const { provider, account } = await connectedProvider(config);
  await switchProviderChain(provider, info);
  const chain = toViemChain(info);
  return {
    account,
    wallet: createWalletClient({ account, chain, transport: custom(provider) }),
    pub: createPublicClient({ chain, transport: http(info.rpc) }) as PublicClient,
  };
}

// Why did a mined transaction revert? Replay it against chain state and read the
// error. State inside a block can differ from before/after it, so try both.
async function revertError(pub: PublicClient, hash: Hash, block: bigint): Promise<Error> {
  try {
    const tx = await pub.getTransaction({ hash });
    for (const at of [block - BigInt(1), block]) {
      try {
        await pub.call({ account: tx.from, to: tx.to ?? undefined, data: tx.input, value: tx.value, blockNumber: at });
      } catch (e) {
        if (/revert/i.test((e as { shortMessage?: string }).shortMessage ?? "")) return e as Error;
      }
    }
  } catch {
    // fall through
  }
  return new Error("Execution reverted for an unknown reason.");
}

async function confirm(pub: PublicClient, hash: Hash) {
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status === "reverted") throw await revertError(pub, hash, receipt.blockNumber);
}

const trim = (value: bigint, decimals: number) => {
  const [int, frac = ""] = formatUnits(value, decimals).split(".");
  const t = frac.slice(0, 8).replace(/0+$/, "");
  return t ? `${int}.${t}` : int;
};
const signed = (value: bigint, decimals: number) => (value > BigInt(0) ? "+" : value < BigInt(0) ? "-" : "") + trim(value < BigInt(0) ? -value : value, decimals);

// Balances just before and just after the transaction's block, for the native coin and
// the tokens involved, plus the fee paid. State this recent is available from any RPC;
// if a balance read fails we still report the fee.
async function settle(pub: PublicClient, account: Address, receipt: TransactionReceipt, tokens: TokenInfo[], chain: ChainInfo): Promise<Settled> {
  const fee = receipt.gasUsed * receipt.effectiveGasPrice + ((receipt as { l1Fee?: bigint }).l1Fee ?? BigInt(0));
  const feePaid = { amount: trim(fee, chain.nativeDecimals), symbol: chain.nativeSymbol };
  const after = receipt.blockNumber;
  const before = after - BigInt(1);
  const changes: BalanceChange[] = [];
  try {
    const erc20 = tokens.filter((t) => t.address);
    const read = (token: TokenInfo, blockNumber: bigint) =>
      pub.readContract({ address: token.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [account], blockNumber });
    const [nativeBefore, nativeAfter, ...rest] = await Promise.all([
      pub.getBalance({ address: account, blockNumber: before }),
      pub.getBalance({ address: account, blockNumber: after }),
      ...erc20.flatMap((t) => [read(t, before), read(t, after)]),
    ]);
    const rows: [string, string | undefined, string | undefined, number, bigint, bigint][] = [
      [chain.nativeSymbol, undefined, chain.icon, chain.nativeDecimals, nativeBefore, nativeAfter],
      ...erc20.map((t, i) => [t.symbol, t.address, t.icon, t.decimals ?? 18, rest[i * 2] as bigint, rest[i * 2 + 1] as bigint] as [string, string | undefined, string | undefined, number, bigint, bigint]),
    ];
    for (const [symbol, address, icon, decimals, b, a] of rows) {
      if (a === b && address) continue; // unchanged token: nothing to report
      changes.push({ symbol, address, icon, before: trim(b, decimals), after: trim(a, decimals), delta: signed(a - b, decimals) });
    }
  } catch {
    // historical state unavailable on this RPC: report only the fee
  }
  return { changes, feePaid };
}

// Wait for the main transaction, report what it did, then fail if it reverted.
async function finalize(pub: PublicClient, hash: Hash, account: Address, progress: Progress, tokens: TokenInfo[], chain: ChainInfo) {
  const receipt = await pub.waitForTransactionReceipt({ hash });
  progress.settled(await settle(pub, account, receipt, tokens, chain));
  if (receipt.status === "reverted") throw await revertError(pub, hash, receipt.blockNumber);
}

// Not enough balance for the amount (or for the network fee): never reaches the wallet.
export class FundsError extends Error {}

type Spend = { token: TokenInfo; raw: bigint };

// What a card takes out of the user's wallet (besides the network fee).
function spendOf(card: TransferCard | SwapCard | WrapCard): Spend {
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

// Does `account` hold enough for this card's amount plus its estimated network fee?
// Returns a user-facing explanation if not. A failed balance read never blocks the user.
export async function fundsProblem(card: TransferCard | SwapCard | WrapCard, account: Address): Promise<string | undefined> {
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

    if (token.address) {
      const balance = await pub.readContract({ address: token.address as Address, abi: erc20Abi, functionName: "balanceOf", args: [account] });
      const decimals = token.decimals ?? 18;
      if (balance < raw) return `Insufficient ${token.symbol}: you have ${trim(balance, decimals)} but this needs ${trim(raw, decimals)}.`;
    }
    const nativeSpend = token.address ? BigInt(0) : raw;
    const native = await pub.getBalance({ address: account });
    if (native < nativeSpend) {
      return `Insufficient ${nativeSymbol}: you have ${trim(native, nativeDecimals)} but this needs ${trim(nativeSpend, nativeDecimals)}${feeText}.`;
    }
    if (native < nativeSpend + fee) {
      return nativeSpend > BigInt(0)
        ? `Not enough ${nativeSymbol} left for network fees: you have ${trim(native, nativeDecimals)}, and this needs ${trim(nativeSpend, nativeDecimals)}${feeText}.`
        : `Not enough ${nativeSymbol} for network fees: you have ${trim(native, nativeDecimals)} and need about ${trim(fee, nativeDecimals)}.`;
    }
  } catch {
    // can't read balances right now: let the wallet decide
  }
}

async function assertFunds(card: TransferCard | SwapCard | WrapCard, account: Address) {
  const problem = await fundsProblem(card, account);
  if (problem) throw new FundsError(problem);
}

// Sends the transfer from the connected wallet. The wallet shows its own
// confirmation, so nothing is sent without approval there. Resolves once the
// transaction is mined successfully; throws for any failure.
export async function sendTransfer(config: Config, card: TransferCard, progress: Progress): Promise<void> {
  const { account, wallet, pub } = await session(config, card.chain);
  const to = getAddress(card.to);
  await assertFunds(card, account);
  progress.prompt("Confirm in wallet…");
  const hash = card.token.address
    ? await wallet.writeContract({
        address: card.token.address as Address,
        abi: erc20Abi,
        functionName: "transfer",
        args: [to, parseUnits(card.amount, card.token.decimals ?? 18)],
      })
    : await wallet.sendTransaction({ to, value: parseUnits(card.amount, card.chain.nativeDecimals) });
  if (!hash) throw new Error("Your wallet didn't return a transaction hash, so the transfer may not have been sent.");
  progress.submitted(hash, `Send ${card.amount} ${card.token.symbol} to ${to.slice(0, 6)}…${to.slice(-4)}`, "Waiting for confirmation…", true);
  await finalize(pub, hash, account, progress, card.token.address ? [card.token] : [], card.chain);
}

// Uniswap V3 SwapRouter02
const routerAbi = parseAbi([
  "struct ExactInputSingleParams { address tokenIn; address tokenOut; uint24 fee; address recipient; uint256 amountIn; uint256 amountOutMinimum; uint160 sqrtPriceLimitX96; }",
  "struct ExactInputParams { bytes path; address recipient; uint256 amountIn; uint256 amountOutMinimum; }",
  "function exactInputSingle(ExactInputSingleParams params) payable returns (uint256 amountOut)",
  "function exactInput(ExactInputParams params) payable returns (uint256 amountOut)",
  "function unwrapWETH9(uint256 amountMinimum, address recipient) payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
]);
// SwapRouter02 constant: "send the output to the router itself" (so it can be unwrapped to the native coin).
const ADDRESS_THIS: Address = "0x0000000000000000000000000000000000000002";

// The router transaction for a swap card (native-out swaps also unwrap the result).
function encodeSwap(card: SwapCard, account: Address): { to: Address; data: Hex; value: bigint } {
  const ex = card.exec;
  const amountIn = BigInt(ex.amountInRaw);
  const minOut = BigInt(ex.minOutRaw);
  const recipient = ex.nativeOut ? ADDRESS_THIS : account;
  const swapCall =
    ex.kind === "single"
      ? encodeFunctionData({
          abi: routerAbi,
          functionName: "exactInputSingle",
          args: [{ tokenIn: ex.tokenIn as Address, tokenOut: ex.tokenOut as Address, fee: ex.fee!, recipient, amountIn, amountOutMinimum: minOut, sqrtPriceLimitX96: BigInt(0) }],
        })
      : encodeFunctionData({ abi: routerAbi, functionName: "exactInput", args: [{ path: ex.path as Hex, recipient, amountIn, amountOutMinimum: minOut }] });
  const data = ex.nativeOut
    ? encodeFunctionData({
        abi: routerAbi,
        functionName: "multicall",
        args: [[swapCall, encodeFunctionData({ abi: routerAbi, functionName: "unwrapWETH9", args: [minOut, account] })]],
      })
    : swapCall;
  return { to: ex.router as Address, data, value: ex.nativeIn ? amountIn : BigInt(0) };
}

// Approve the router if needed, then swap. Amounts are fixed by the quote, and
// the router enforces the minimum received (slippage protection) on-chain.
export async function executeSwap(config: Config, card: SwapCard, progress: Progress): Promise<void> {
  const { account, wallet, pub } = await session(config, card.chain);
  const ex = card.exec;
  const router = ex.router as Address;
  const amountIn = BigInt(ex.amountInRaw);
  await assertFunds(card, account);

  if (!ex.nativeIn) {
    const allowance = await pub.readContract({ address: ex.tokenIn as Address, abi: erc20Abi, functionName: "allowance", args: [account, router] });
    if (allowance < amountIn) {
      progress.prompt(`Approve ${card.tokenIn.symbol} in wallet…`);
      const approval = await wallet.writeContract({ address: ex.tokenIn as Address, abi: erc20Abi, functionName: "approve", args: [router, amountIn] });
      if (!approval) throw new Error("Your wallet didn't return a transaction hash for the approval.");
      progress.submitted(approval, `Approve ${card.tokenIn.symbol} for swapping`, "Waiting for approval…", false);
      await confirm(pub, approval);
    }
  }

  const swapTx = encodeSwap(card, account);

  progress.prompt("Confirm swap in wallet…");
  const hash = await wallet.sendTransaction({ to: swapTx.to, data: swapTx.data, value: swapTx.value });
  if (!hash) throw new Error("Your wallet didn't return a transaction hash, so the swap may not have been sent.");
  progress.submitted(hash, `Swap ${card.amountIn} ${card.tokenIn.symbol} for ${card.tokenOut.symbol}`, "Waiting for confirmation…", true);
  await finalize(pub, hash, account, progress, [card.tokenIn, card.tokenOut].filter((t) => t.address), card.chain);
}

// WETH9-style wrapped native token (WETH, WPOL, WBNB...): deposit native 1:1, withdraw it back.
const wrappedAbi = parseAbi(["function deposit() payable", "function withdraw(uint256 wad)"]);

export async function executeWrap(config: Config, card: WrapCard, progress: Progress): Promise<void> {
  const { account, wallet, pub } = await session(config, card.chain);
  const contract = card.exec.contract as Address;
  const amount = BigInt(card.exec.amountRaw);
  const wrapping = card.mode === "wrap";
  await assertFunds(card, account);

  progress.prompt(wrapping ? "Confirm wrap in wallet…" : "Confirm unwrap in wallet…");
  const hash = wrapping
    ? await wallet.writeContract({ address: contract, abi: wrappedAbi, functionName: "deposit", value: amount })
    : await wallet.writeContract({ address: contract, abi: wrappedAbi, functionName: "withdraw", args: [amount] });
  if (!hash) throw new Error("Your wallet didn't return a transaction hash, so it may not have been sent.");
  progress.submitted(hash, `${wrapping ? "Wrap" : "Unwrap"} ${card.amount} ${card.tokenIn.symbol}`, "Waiting for confirmation…", true);
  await finalize(pub, hash, account, progress, [card.tokenIn, card.tokenOut].filter((t) => t.address), card.chain);
}

export type Simulation = {
  ok: boolean;
  reason?: string; // why it would fail
  changes: BalanceChange[]; // expected balance changes
  steps: { label: string; ok: boolean }[]; // e.g. approval, then swap
  gas?: string;
  fee?: { amount: string; symbol: string };
};

type SimCall = { label: string; to: Address; data?: Hex; value?: bigint };
const NATIVE_ASSET = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

// Dry-run the card's transaction(s) against the chain's current state, as the
// connected wallet, without sending anything. Steps run in order and share state,
// so a swap that needs an approval is simulated with that approval in place.
export async function simulateCard(config: Config, card: TransferCard | SwapCard | WrapCard): Promise<Simulation> {
  const account = getConnection(config).address;
  if (!account) throw new Error("Connect your wallet first.");
  const chain = toViemChain(card.chain);
  const pub = createPublicClient({ chain, transport: http(card.chain.rpc) }) as PublicClient;

  const calls: SimCall[] = [];
  if (card.type === "transfer") {
    const to = getAddress(card.to);
    calls.push(
      card.token.address
        ? { label: "Transfer", to: card.token.address as Address, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, parseUnits(card.amount, card.token.decimals ?? 18)] }) }
        : { label: "Transfer", to, value: parseUnits(card.amount, card.chain.nativeDecimals) },
    );
  } else if (card.type === "wrap") {
    const amount = BigInt(card.exec.amountRaw);
    const wrapping = card.mode === "wrap";
    calls.push({
      label: wrapping ? "Wrap" : "Unwrap",
      to: card.exec.contract as Address,
      data: wrapping ? encodeFunctionData({ abi: wrappedAbi, functionName: "deposit" }) : encodeFunctionData({ abi: wrappedAbi, functionName: "withdraw", args: [amount] }),
      value: wrapping ? amount : undefined,
    });
  } else {
    const ex = card.exec;
    const amountIn = BigInt(ex.amountInRaw);
    if (!ex.nativeIn) {
      const allowance = await pub.readContract({ address: ex.tokenIn as Address, abi: erc20Abi, functionName: "allowance", args: [account, ex.router as Address] });
      if (allowance < amountIn) {
        calls.push({ label: "Approval", to: ex.tokenIn as Address, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [ex.router as Address, amountIn] }) });
      }
    }
    const tx = encodeSwap(card, account);
    calls.push({ label: "Swap", to: tx.to, data: tx.data, value: tx.value });
  }

  // Not enough balance: say so plainly instead of a raw simulation error.
  const shortOnFunds = await fundsProblem(card, account);
  if (shortOnFunds) {
    return { ok: false, reason: shortOnFunds, changes: [], steps: calls.map((c) => ({ label: c.label, ok: false })) };
  }

  let sim;
  try {
    sim = await pub.simulateCalls({
      account,
      calls: calls.map((c) => ({ to: c.to, data: c.data, value: c.value })),
      traceAssetChanges: true,
    });
  } catch (e) {
    // Some failures (e.g. not enough funds) reject the whole request instead of one call: still a verdict.
    const message = walletErrorMessage(e, false);
    if (/^(Insufficient funds|Your token balance|The transaction would fail)/.test(message)) {
      return { ok: false, reason: message, changes: [], steps: calls.map((c) => ({ label: c.label, ok: false })) };
    }
    if (/simulate|not supported|does not exist|method/i.test(`${(e as Error).message}`)) {
      throw new Error(`${card.chain.name}'s RPC doesn't support simulation, so I can't preview this one.`);
    }
    throw e;
  }

  const steps = sim.results.map((r, i) => ({ label: calls[i].label, ok: r.status === "success" }));
  const failed = sim.results.findIndex((r) => r.status === "failure");
  const reason = failed >= 0 ? walletErrorMessage((sim.results[failed] as { error?: unknown }).error, false) : undefined;

  const known = new Map<string, TokenInfo>();
  for (const t of card.type === "swap" ? [card.tokenIn, card.tokenOut] : card.type === "wrap" ? [card.tokenIn, card.tokenOut] : [card.token]) {
    if (t.address) known.set(t.address.toLowerCase(), t);
  }
  const changes: BalanceChange[] = [];
  if (failed < 0) {
    for (const a of sim.assetChanges) {
      if (a.value.diff === BigInt(0)) continue;
      const isNative = a.token.address.toLowerCase() === NATIVE_ASSET;
      const decimals = isNative ? card.chain.nativeDecimals : a.token.decimals ?? 18;
      changes.push({
        symbol: isNative ? card.chain.nativeSymbol : a.token.symbol ?? "?",
        address: isNative ? undefined : a.token.address,
        icon: isNative ? card.chain.icon : known.get(a.token.address.toLowerCase())?.icon,
        before: trim(a.value.pre, decimals),
        after: trim(a.value.post, decimals),
        delta: signed(a.value.diff, decimals),
      });
    }
  }

  const gasUsed = sim.results.reduce((sum, r) => sum + (r.gasUsed ?? BigInt(0)), BigInt(0));
  const gasPrice = await pub.getGasPrice();
  return {
    ok: failed < 0,
    reason,
    changes,
    steps,
    gas: gasUsed.toString(),
    fee: { amount: trim(gasUsed * gasPrice, card.chain.nativeDecimals), symbol: card.chain.nativeSymbol },
  };
}

type ErrorLike = { name?: string; shortMessage?: string; message?: string; details?: string; cause?: unknown };

function causes(e: unknown): ErrorLike[] {
  const out: ErrorLike[] = [];
  let cur = e as ErrorLike | undefined;
  for (let i = 0; cur && i < 6; i++) {
    out.push(cur);
    cur = cur.cause as ErrorLike | undefined;
  }
  return out;
}

// Contract reverts come back as several differently-worded messages; pull out the reason.
function findRevert(e: unknown): { reason?: string } | undefined {
  for (const c of causes(e)) {
    for (const text of [c.shortMessage, c.message, c.details]) {
      if (!text) continue;
      if (/unknown reason/i.test(text)) return {};
      const m = text.match(/reverted with (?:the following )?reason:\s*([^\n]+)/i);
      if (m) return { reason: m[1].trim() };
      if (/execution reverted|reverted/i.test(text)) return {};
    }
  }
}

// `mined`: the transaction that failed had already been sent.
export function walletErrorMessage(e: unknown, mined = false): string {
  if (e instanceof FundsError) return e.message;
  const err = e as { code?: number; shortMessage?: string; message?: string };
  const text = causes(e).map((c) => `${c.name ?? ""} ${c.shortMessage ?? ""} ${c.message ?? ""} ${c.details ?? ""}`).join(" ");
  if (err.code === 4001 || /user (rejected|denied)|UserRejected/i.test(text)) return "You rejected the request in your wallet.";
  if (/InsufficientFunds|insufficient funds/i.test(text)) return "Insufficient funds: your balance doesn't cover the amount plus network fees.";
  if (/transfer amount exceeds balance/i.test(text)) return "Your token balance is too low for this transaction.";
  if (/Too little received|STF|slippage/i.test(text)) return "The price moved too much while the swap was pending, so it was cancelled to protect you. Get a fresh quote and try again.";
  if (/ConnectorNotConnected|connector not connected|Connect your wallet first/i.test(text)) return "Your wallet isn't connected. Connect it and try again.";
  if (/SwitchChain|ChainMismatch|wallet_switchEthereumChain|wallet_addEthereumChain/i.test(text)) return "Couldn't switch your wallet to the right network. Switch it manually and try again.";
  const revert = findRevert(e);
  if (revert) {
    const reason = revert.reason ?? "the contract gave no reason";
    return mined ? `The transaction was reverted on-chain: ${reason}.` : `The transaction would fail: ${reason}.`;
  }
  const message = (err.shortMessage ?? err.message ?? "").split("\n")[0].trim();
  return message ? message.slice(0, 220) : "The wallet request failed.";
}
