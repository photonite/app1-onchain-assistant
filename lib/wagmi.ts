import { createConfig, http } from "wagmi";
import { injected } from "wagmi/connectors";
import type { Chain, Transport } from "viem";
import { POPULAR_CHAINS, TESTNET_CHAINS } from "./onchain/registry";

// Browser wallets (MetaMask, Rabby, Coinbase Wallet...) are discovered via
// EIP-6963; `injected()` is the fallback for older wallets. The chains here are
// only the curated ones (popular + testnets), since sending/switching goes
// through the wallet's own provider (lib/wallet.ts) and so works for any chain.
const CHAINS = [...POPULAR_CHAINS, ...TESTNET_CHAINS];

export const wagmiConfig = createConfig({
  chains: CHAINS.map((e) => e.chain) as unknown as readonly [Chain, ...Chain[]],
  connectors: [injected()],
  transports: Object.fromEntries(CHAINS.map((e) => [e.chain.id, http(e.rpc)])) as Record<number, Transport>,
  ssr: true,
});
