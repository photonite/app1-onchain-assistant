// Typed card payloads streamed from the server and rendered by components/cards.tsx.

// Everything the browser needs to know about a chain (so any chain works, not just a fixed list).
export type ChainInfo = {
  key: string;
  name: string;
  id: number;
  explorer: string; // base URL, e.g. https://etherscan.io ("" if the chain has none)
  explorerName: string;
  icon: string;
  nativeSymbol: string;
  nativeName: string;
  nativeDecimals: number;
  rpc: string;
};

export type TokenInfo = {
  symbol: string;
  address?: string; // undefined = the chain's native coin
  decimals?: number;
  icon?: string;
};

export type Leg = { direction: "sent" | "received"; token: TokenInfo; amount: string };
export type Fee = { amount: string; symbol: string; usd?: string; estimated?: boolean };
export type RiskFlag = {
  level: "high" | "medium" | "low" | "info";
  label: string;
  detail?: string;
};

export type BalanceCard = {
  type: "balance";
  chain: ChainInfo;
  address: string;
  name?: string; // the ENS name the address came from, if the user gave a name
  balances: { token: TokenInfo; amount: string }[];
};

export type TxCard = {
  type: "tx";
  chain: ChainInfo;
  hash: string;
  status: "success" | "reverted" | "pending" | "not_found";
  block?: string;
  from?: string;
  to?: string;
  legs: Leg[];
  fee?: Fee;
  flags: RiskFlag[];
};

export type PriceCard = {
  type: "price";
  symbol: string;
  usd: string;
  updatedAt: string;
  source: string;
  chain?: ChainInfo; // set when the price is of a token on a specific chain
  token?: TokenInfo;
  amount?: string; // "how much is <amount> worth": the quantity priced...
  total?: string; // ...and its USD value
};

// A swap worked out without preparing a transaction: either how much you would
// receive for an amount ("pay"), or how much you would need to pay for an amount ("receive").
export type EstimateCard = {
  type: "estimate";
  chain: ChainInfo;
  mode: "pay" | "receive";
  tokenIn: TokenInfo;
  tokenOut: TokenInfo;
  amountIn: string;
  amountOut: string;
  rate: string;
  route: string;
  priceImpact?: string;
  flags: RiskFlag[];
};

export type TransferCard = {
  type: "transfer";
  chain: ChainInfo;
  to: string;
  toName?: string; // the ENS name the recipient was resolved from, if the user gave a name
  token: TokenInfo;
  amount: string;
  fee?: Fee;
  flags: RiskFlag[];
};

export type SwapExec = {
  router: string;
  wrappedNative: string;
  tokenIn: string; // ERC-20 address used on-chain (the wrapped native token when selling the native coin)
  tokenOut: string;
  kind: "single" | "multi";
  fee?: number; // single hop
  path?: string; // multi hop, packed (token, fee, token, ...)
  amountInRaw: string;
  minOutRaw: string;
  nativeIn: boolean;
  nativeOut: boolean;
};

export type SwapCard = {
  type: "swap";
  chain: ChainInfo;
  tokenIn: TokenInfo;
  tokenOut: TokenInfo;
  amountIn: string;
  amountOut: string;
  minOut: string;
  slippage: string; // e.g. "0.5%"
  rate: string; // e.g. "1 ETH = 3,200 USDC"
  route: string; // e.g. "ETH → USDC (0.05% pool)"
  priceImpact?: string;
  fee?: Fee;
  flags: RiskFlag[];
  exec: SwapExec;
};

// Wrap (native -> wrapped, e.g. POL -> WPOL) or unwrap (the reverse). Always 1:1.
export type WrapCard = {
  type: "wrap";
  mode: "wrap" | "unwrap";
  chain: ChainInfo;
  tokenIn: TokenInfo;
  tokenOut: TokenInfo;
  amount: string;
  fee?: Fee;
  flags: RiskFlag[];
  exec: { contract: string; amountRaw: string };
};

export type SwitchCard = { type: "switch"; chain: ChainInfo };

// An ENS lookup: name -> address (forward) or address -> primary name (reverse).
export type NameCard = {
  type: "name";
  chain: ChainInfo; // ENS lives on Ethereum (used for explorer links)
  direction: "forward" | "reverse";
  name?: string; // reverse: undefined when the address has no primary name
  address?: string;
  avatar?: string;
  records: { label: string; value: string; href?: string }[]; // public profile records
  verified?: boolean; // reverse: the name resolves back to this address
};

export type Card = BalanceCard | TxCard | PriceCard | EstimateCard | TransferCard | SwapCard | WrapCard | SwitchCard | NameCard;

// One transaction sent from a card. An action can take several (approve, then swap).
export type ExecutedTx = { hash: string; label: string; kind: "approval" | "main" };

// A balance before and after the (main) transaction.
export type BalanceChange = {
  symbol: string;
  address?: string; // undefined for the native coin
  icon?: string;
  before: string;
  after: string;
  delta: string; // signed, e.g. "-0.01" or "+16.75"
};

// What happened when the user executed a card's action (transfer / swap / wrap), saved
// in the conversation so the card stays locked and the model knows the transactions.
export type ExecutionRecord = {
  cardIndex: number; // which part of the message holds the card
  kind: "transfer" | "swap" | "wrap" | "unwrap";
  // "approved": only the approval was sent so far, so the card can still be executed.
  status: "approved" | "pending" | "success" | "failed";
  transactions?: ExecutedTx[]; // in the order they were sent
  hash?: string; // the main transaction (older records only have this)
  reason?: string; // why it failed
  changes?: BalanceChange[];
  feePaid?: { amount: string; symbol: string };
  summary: string; // e.g. "Swap of 0.01 ETH for USDC"
  chain: string;
  chainId: number;
};
