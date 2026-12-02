import {
  erc20Abi,
  formatEther,
  getAddress,
  isAddressEqual,
  maxUint256,
  parseEventLogs,
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
  zeroAddress,
} from "viem";
import type { BalanceCard, Card, Leg, PriceCard, RiskFlag, TokenInfo, TransferCard, TxCard } from "../cards";
import { lookupAddress, lookupName } from "./ens";
import { swap } from "./swap";
import { wrap } from "./wrap";
import { TOKENS, toChainInfo } from "./registry";
import { client, erc20Token, fmt, makeFee, nativeToken, readErc20, readFeed, UserInputError } from "./shared";
import type { ValidatedRequest } from "./validate";

const DEAD = "0x000000000000000000000000000000000000dEaD";

export async function runQuery(req: ValidatedRequest): Promise<Card> {
  switch (req.kind) {
    case "balance":
      return balance(req);
    case "tx":
      return tx(req);
    case "price":
      return price(req.symbol);
    case "transfer":
      return transfer(req);
    case "swap":
      return swap(req);
    case "wrap":
      return wrap(req);
    case "name":
      return req.name ? lookupName(req.name) : lookupAddress(req.address!);
    case "switch":
      return { type: "switch", chain: toChainInfo(req.chain) };
  }
}

async function balance(req: Extract<ValidatedRequest, { kind: "balance" }>): Promise<BalanceCard> {
  const { chain, address, token, name } = req;
  const c = client(chain);
  const balances: BalanceCard["balances"] = [];

  if (token.type === "erc20") {
    const info = await readErc20(c, chain, token.address);
    const raw = await c.readContract({
      address: token.address,
      abi: erc20Abi,
      functionName: "balanceOf",
      args: [address],
    });
    balances.push({ token: info, amount: fmt(raw, info.decimals ?? 18) });
  } else {
    balances.push({
      token: nativeToken(chain),
      amount: formatEther(await c.getBalance({ address })),
    });
  }

  const entries = Object.entries(TOKENS[chain.key] ?? {});
  if (token.type === "all" && entries.length) {
    const results = await c.multicall({
      contracts: entries.flatMap(([, addr]) => [
        { address: addr, abi: erc20Abi, functionName: "balanceOf", args: [address] },
        { address: addr, abi: erc20Abi, functionName: "decimals" },
      ] as const),
    });
    entries.forEach(([symbol, addr], i) => {
      const bal = results[i * 2];
      const dec = results[i * 2 + 1];
      if (bal.status === "success" && dec.status === "success" && (bal.result as bigint) > BigInt(0)) {
        const decimals = dec.result as number;
        balances.push({
          token: erc20Token(chain, addr, symbol, decimals),
          amount: fmt(bal.result as bigint, decimals),
        });
      }
    });
  }
  return { type: "balance", chain: toChainInfo(chain), address, name, balances };
}

async function tx(req: Extract<ValidatedRequest, { kind: "tx" }>): Promise<TxCard> {
  const c = client(req.chain);
  const info = toChainInfo(req.chain);
  const base = { type: "tx", chain: info, hash: req.hash, legs: [], flags: [] } as const;

  let receipt, t;
  try {
    [receipt, t] = await Promise.all([
      c.getTransactionReceipt({ hash: req.hash }),
      c.getTransaction({ hash: req.hash }),
    ]);
  } catch (error) {
    if (!(error instanceof TransactionReceiptNotFoundError || error instanceof TransactionNotFoundError)) {
      throw error;
    }
    // No receipt: either still pending or unknown on this chain.
    try {
      await c.getTransaction({ hash: req.hash });
      return { ...base, legs: [], flags: [], status: "pending" };
    } catch {
      return {
        ...base,
        legs: [],
        status: "not_found",
        flags: [
          {
            level: "info",
            label: "Not found on this chain",
            detail: "It may be on another chain, or too old for the public RPC to keep.",
          },
        ],
      };
    }
  }

  const sender = receipt.from;
  const flags: RiskFlag[] = [];
  const legs: Leg[] = [];
  const native = nativeToken(req.chain);

  if (t.value > BigInt(0)) {
    legs.push({ direction: "sent", token: native, amount: formatEther(t.value) });
  }

  const logs = parseEventLogs({
    abi: erc20Abi,
    logs: receipt.logs,
    eventName: ["Transfer", "Approval"],
  });
  const tokenAddrs = [...new Set(logs.map((l) => l.address))].slice(0, 10);
  const metas = tokenAddrs.length
    ? await c.multicall({
        contracts: tokenAddrs.flatMap((a) => [
          { address: a, abi: erc20Abi, functionName: "symbol" },
          { address: a, abi: erc20Abi, functionName: "decimals" },
        ] as const),
      })
    : [];
  const meta = new Map<string, TokenInfo>();
  tokenAddrs.forEach((a, i) => {
    const sym = metas[i * 2];
    const dec = metas[i * 2 + 1];
    if (sym.status === "success" && dec.status === "success") {
      meta.set(a, erc20Token(req.chain, a, sym.result as string, dec.result as number));
    }
  });

  for (const log of logs) {
    const token = meta.get(log.address);
    if (!token) continue;
    if (log.eventName === "Transfer") {
      const { from, to, value } = log.args;
      const amount = fmt(value, token.decimals ?? 18);
      if (isAddressEqual(from, sender)) legs.push({ direction: "sent", token, amount });
      else if (isAddressEqual(to, sender)) legs.push({ direction: "received", token, amount });
    } else if (isAddressEqual(log.args.owner, sender) && log.args.value >= maxUint256 / BigInt(2)) {
      flags.push({
        level: "medium",
        label: "Unlimited token approval",
        detail: `${log.args.spender} can move all of your ${token.symbol}.`,
      });
    }
  }

  if (receipt.status === "reverted") {
    flags.push({ level: "high", label: "Transaction reverted", detail: "It failed, but gas was still spent." });
  }
  if (t.input !== "0x") {
    flags.push({
      level: "info",
      label: "Contract interaction",
      detail: "Internal native-coin transfers made by the contract aren't shown.",
    });
  }

  // OP-stack chains add an L1 data fee that isn't part of gasUsed * gasPrice.
  const l1Fee = (receipt as { l1Fee?: bigint }).l1Fee ?? BigInt(0);
  const feeWei = receipt.gasUsed * receipt.effectiveGasPrice + l1Fee;

  return {
    ...base,
    status: receipt.status,
    block: receipt.blockNumber.toString(),
    from: getAddress(receipt.from),
    to: receipt.to ? getAddress(receipt.to) : undefined,
    legs: legs.slice(0, 8),
    fee: await makeFee(feeWei, req.chain),
    flags,
  };
}

async function price(symbol: string): Promise<PriceCard> {
  const { decimals, answer, updatedAt } = await readFeed(symbol);
  return {
    type: "price",
    symbol,
    usd: `$${fmt(answer, decimals)}`,
    updatedAt: new Date(updatedAt * 1000).toISOString(),
    source: "Chainlink price feed on Ethereum",
  };
}

async function transfer(req: Extract<ValidatedRequest, { kind: "transfer" }>): Promise<TransferCard> {
  const { chain, to, toName, amount, token } = req;
  const c = client(chain);
  const info = token.type === "erc20" ? await readErc20(c, chain, token.address) : nativeToken(chain);

  const fraction = amount.split(".")[1] ?? "";
  if (fraction.length > (info.decimals ?? 18)) {
    throw new UserInputError(`${info.symbol} supports at most ${info.decimals} decimal places, but you gave ${fraction.length}.`);
  }

  const [code, nonce, bal, gasPrice] = await Promise.all([
    c.getCode({ address: to }),
    c.getTransactionCount({ address: to }),
    c.getBalance({ address: to }),
    c.getGasPrice(),
  ]);

  const flags: RiskFlag[] = [];
  if (isAddressEqual(to, zeroAddress) || isAddressEqual(to, DEAD)) {
    flags.push({ level: "high", label: "Burn address", detail: "Funds sent here are permanently lost." });
  }
  if (token.type === "erc20" && isAddressEqual(to, token.address)) {
    flags.push({ level: "high", label: "Recipient is the token contract", detail: "Tokens sent to their own contract are usually unrecoverable." });
  }
  if (code?.startsWith("0xef0100")) {
    // EIP-7702: a normal wallet that delegates its logic to a contract.
    flags.push({ level: "low", label: "Delegated account (EIP-7702)", detail: "A regular wallet that runs smart-contract code. Usually fine, but worth knowing." });
  } else if (code && code !== "0x") {
    flags.push({ level: "medium", label: "Recipient is a smart contract", detail: "Make sure it can receive and release these funds." });
  } else if (nonce === 0 && bal === BigInt(0)) {
    flags.push({ level: "low", label: "Brand-new address", detail: "No on-chain history. Double-check the address." });
  }

  if (toName) {
    flags.push({ level: "info", label: `Resolved from ${toName}`, detail: `${toName} points to ${getAddress(to)} right now. Check that this is the address you mean.` });
    // Look-alike characters are a common way to impersonate someone's name.
    if (/[^\x00-\x7F]/.test(toName)) {
      flags.push({ level: "medium", label: "Name has special characters", detail: "Names with look-alike characters can be used to impersonate someone. Double-check the address." });
    }
  }

  // 21,000 gas for a plain transfer; ~65,000 is typical for an ERC-20 transfer.
  const gas = BigInt(token.type === "erc20" ? 65000 : 21000);
  return {
    type: "transfer",
    chain: toChainInfo(chain),
    to: getAddress(to),
    toName,
    token: info,
    amount,
    fee: await makeFee(gas * gasPrice, chain, true),
    flags,
  };
}
