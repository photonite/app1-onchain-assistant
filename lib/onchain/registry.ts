import type { Address } from "viem";
import {
  arbitrum, arbitrumSepolia, avalanche, base, baseSepolia, bsc, gnosis, linea, mainnet, optimism, optimismSepolia,
  polygon, polygonAmoy, scroll, sepolia, type Chain,
} from "viem/chains";
import type { ChainInfo } from "../cards";

export type ChainKey = string;

// Uniswap V3 deployment on a chain (official addresses, verified on-chain).
export type SwapConfig = {
  quoter: Address;
  router: Address;
  wrappedNative: Address;
  // Tokens to route through when there's no direct pool, besides the wrapped native token.
  connectors: Address[];
};

export type ChainEntry = {
  key: ChainKey;
  chain: Chain;
  aliases: readonly string[];
  rpc: string;
  iconFolder?: string; // trustwallet asset folder
  swap?: SwapConfig;
  // The chain's wrapped native token (WETH, WPOL...), for wrap/unwrap.
  wrappedNative?: Address;
  popular: boolean;
};

const UNI_V3_MAINNET_STYLE = {
  quoter: "0x61fFE014bA17989E743c5F6cB21bF9697530B21e",
  router: "0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45",
} as const;

// The curated set: the chains most people use, with working public RPCs.
// Any other chain is resolved on demand from viem's full list (server side).
const POPULAR: ChainEntry[] = [
  {
    key: "ethereum", chain: mainnet, popular: true, iconFolder: "ethereum",
    aliases: ["ethereum", "eth", "mainnet", "ethereum mainnet"],
    rpc: "https://ethereum-rpc.publicnode.com",
    swap: {
      ...UNI_V3_MAINNET_STYLE,
      wrappedNative: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
      connectors: ["0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", "0xdAC17F958D2ee523a2206206994597C13D831ec7"],
    },
  },
  {
    key: "base", chain: base, popular: true, iconFolder: "base",
    aliases: ["base", "base mainnet"],
    rpc: "https://base-rpc.publicnode.com",
    swap: {
      quoter: "0x3d4e44Eb1374240CE5F1B871ab261CD16335B76a",
      router: "0x2626664c2603336E57B271c5C0b26F421741e481",
      wrappedNative: "0x4200000000000000000000000000000000000006",
      connectors: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
    },
  },
  {
    key: "optimism", chain: optimism, popular: true, iconFolder: "optimism",
    aliases: ["optimism", "op", "op mainnet", "optimism mainnet"],
    rpc: "https://optimism-rpc.publicnode.com",
    swap: {
      ...UNI_V3_MAINNET_STYLE,
      wrappedNative: "0x4200000000000000000000000000000000000006",
      connectors: ["0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85", "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58"],
    },
  },
  {
    key: "arbitrum", chain: arbitrum, popular: true, iconFolder: "arbitrum",
    aliases: ["arbitrum", "arbitrum one", "arb"],
    rpc: "https://arbitrum-one-rpc.publicnode.com",
    swap: {
      ...UNI_V3_MAINNET_STYLE,
      wrappedNative: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
      connectors: ["0xaf88d065e77c8cC2239327C5EDb3A432268e5831", "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9"],
    },
  },
  {
    key: "polygon", chain: polygon, popular: true, iconFolder: "polygon",
    aliases: ["polygon", "polygon pos", "matic", "pol"],
    rpc: "https://polygon-bor-rpc.publicnode.com",
    swap: {
      ...UNI_V3_MAINNET_STYLE,
      wrappedNative: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
      connectors: ["0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", "0xc2132D05D31c914a87C6611C10748AEb04B58e8F"],
    },
  },
  {
    key: "bsc", chain: bsc, popular: true, iconFolder: "smartchain",
    aliases: ["bnb chain", "bnb smart chain", "bsc", "binance smart chain", "binance", "bnb"],
    rpc: "https://bsc-rpc.publicnode.com",
    swap: {
      quoter: "0x78D78E420Da98ad378D7799bE8f4AF69033EB077",
      router: "0xB971eF87ede563556b2ED4b1C0b0019111Dd85d2",
      wrappedNative: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
      connectors: ["0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", "0x55d398326f99059fF775485246999027B3197955"],
    },
  },
  {
    key: "avalanche", chain: avalanche, popular: true, iconFolder: "avalanchec",
    aliases: ["avalanche", "avax", "avalanche c-chain", "avalanche c chain"],
    rpc: "https://avalanche-c-chain-rpc.publicnode.com",
    swap: {
      quoter: "0xbe0F5544EC67e9B3b2D979aaA43f18Fd87E6257F",
      router: "0xbb00FF08d01D300023C629E8fFfFcb65A5a578cE",
      wrappedNative: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7",
      connectors: ["0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E", "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7"],
    },
  },
  { key: "gnosis", chain: gnosis, popular: true, iconFolder: "xdai", aliases: ["gnosis", "gnosis chain", "xdai"], rpc: "https://gnosis-rpc.publicnode.com", wrappedNative: "0xe91D153E0b41518A2Ce8Dd3D7944Fa863463a97d" },
  { key: "linea", chain: linea, popular: true, iconFolder: "linea", aliases: ["linea", "linea mainnet"], rpc: "https://linea-rpc.publicnode.com", wrappedNative: "0xe5D7C2a44FfDDf6b295A15c148167daaAf5Cf34f" },
  { key: "scroll", chain: scroll, popular: true, iconFolder: "scroll", aliases: ["scroll"], rpc: "https://scroll-rpc.publicnode.com", wrappedNative: "0x5300000000000000000000000000000000000004" },
];

// Uniswap V3 on testnets shares one set of addresses across Base, Optimism and
// Arbitrum Sepolia only in part, so each is spelled out (verified on-chain).
// Testnets are listed separately: same features, but never the default choice.
const TESTNETS: ChainEntry[] = [
  {
    key: "sepolia", chain: sepolia, popular: false, iconFolder: "ethereum",
    aliases: ["sepolia", "ethereum sepolia", "eth sepolia"],
    rpc: "https://ethereum-sepolia-rpc.publicnode.com",
    swap: {
      quoter: "0xEd1f6473345F45b75F8179591dd5bA1888cf2FB3",
      router: "0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E",
      wrappedNative: "0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14",
      connectors: ["0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"],
    },
  },
  {
    key: "base-sepolia", chain: baseSepolia, popular: false, iconFolder: "base",
    aliases: ["base sepolia"],
    rpc: "https://base-sepolia-rpc.publicnode.com",
    swap: {
      quoter: "0xC5290058841028F1614F3A6F0F5816cAd0df5E27",
      router: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4",
      wrappedNative: "0x4200000000000000000000000000000000000006",
      connectors: ["0x036CbD53842c5426634e7929541eC2318f3dCF7e"],
    },
  },
  {
    key: "optimism-sepolia", chain: optimismSepolia, popular: false, iconFolder: "optimism",
    aliases: ["optimism sepolia", "op sepolia"],
    rpc: "https://optimism-sepolia-rpc.publicnode.com",
    swap: {
      quoter: "0xC5290058841028F1614F3A6F0F5816cAd0df5E27",
      router: "0x94cC0AaC535CCDB3C01d6787D6413C739ae12bc4",
      wrappedNative: "0x4200000000000000000000000000000000000006",
      connectors: [],
    },
  },
  {
    key: "arbitrum-sepolia", chain: arbitrumSepolia, popular: false, iconFolder: "arbitrum",
    aliases: ["arbitrum sepolia", "arb sepolia"],
    rpc: "https://arbitrum-sepolia-rpc.publicnode.com",
    swap: {
      quoter: "0x2779a0CC1c3e0E44D2542EC3e79e3864Ae93Ef0B",
      router: "0x101F443B4d1b059569D643917553c771E1b9663E",
      wrappedNative: "0x980B62Da83eFf3D4576C647993b0c1D7faf17c73",
      connectors: [],
    },
  },
  {
    key: "polygon-amoy", chain: polygonAmoy, popular: false, iconFolder: "polygon",
    aliases: ["polygon amoy", "amoy"],
    rpc: "https://polygon-amoy-bor-rpc.publicnode.com",
    wrappedNative: "0x360ad4f9a9A8EFe9A8DCB5f461c4Cc1047E1Dcf9",
  },
];

// The wrapped native token on a chain, if we know it (all swap chains have one).
export function wrappedNativeOf(entry: ChainEntry): Address | undefined {
  return entry.wrappedNative ?? entry.swap?.wrappedNative;
}

const CURATED: ChainEntry[] = [...POPULAR, ...TESTNETS];
export const CHAINS: Record<ChainKey, ChainEntry> = Object.fromEntries(CURATED.map((e) => [e.key, e]));
export const POPULAR_CHAINS: readonly ChainEntry[] = POPULAR;
export const TESTNET_CHAINS: readonly ChainEntry[] = TESTNETS;
export const SWAP_CHAINS: readonly ChainEntry[] = CURATED.filter((e) => e.swap);
export const SUPPORTED_CHAINS = POPULAR.map((e) => e.chain.name);

// Resolve one of the popular chains by name or alias.
export function resolveChain(name: string): ChainKey | undefined {
  const n = name.trim().toLowerCase();
  return CURATED.find((e) => e.aliases.includes(n) || e.chain.name.toLowerCase() === n)?.key;
}

export function popularById(id: number | undefined): ChainEntry | undefined {
  return CURATED.find((e) => e.chain.id === id);
}

// Well-known ERC-20s per chain (symbol -> contract), used for "all balances".
// Other symbols are looked up in the Uniswap token list, or by contract address.
export const TOKENS: Record<ChainKey, Record<string, Address>> = {
  ethereum: {
    USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    DAI: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    WETH: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2",
    WBTC: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
    LINK: "0x514910771AF9Ca656af840dff83E8264EcF986CA",
    UNI: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
  },
  base: {
    USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    DAI: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb",
    WETH: "0x4200000000000000000000000000000000000006",
  },
  optimism: {
    USDC: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
    USDT: "0x94b008aA00579c1307B0EF2c499aD98a8ce58e58",
    DAI: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1",
    WETH: "0x4200000000000000000000000000000000000006",
  },
  arbitrum: {
    USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9",
    DAI: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1",
    WETH: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1",
  },
  polygon: {
    USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359",
    USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F",
    DAI: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    WETH: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619",
    WPOL: "0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270",
  },
  bsc: {
    USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    USDT: "0x55d398326f99059fF775485246999027B3197955",
    WBNB: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c",
  },
  avalanche: {
    USDC: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E",
    USDT: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7",
    WAVAX: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7",
  },
  gnosis: {},
  linea: {},
  scroll: {},
};

// Chainlink USD price feeds on Ethereum mainnet.
export const PRICE_FEEDS: Record<string, Address> = {
  ETH: "0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419",
  BTC: "0xF4030086522a5bEEa4988F8cA5B36dbC97BeE88c",
  LINK: "0x2c1d072e956AFFC0D435Cb7AC38EF18d24d9127c",
  USDC: "0x8fFfFfd4AfB6115b954Bd326cbe7B4BA576818f6",
};

const ICON_BASE = "https://raw.githubusercontent.com/trustwallet/assets/master/blockchains";
export const iconBase = ICON_BASE;

// The serializable chain description sent to the browser inside cards.
export function toChainInfo(entry: ChainEntry): ChainInfo {
  const { chain } = entry;
  const explorer = chain.blockExplorers?.default;
  return {
    key: entry.key,
    name: chain.name,
    id: chain.id,
    explorer: explorer ? explorer.url.replace(/\/$/, "") : "",
    explorerName: explorer?.name ?? "block explorer",
    icon: entry.iconFolder ? `${ICON_BASE}/${entry.iconFolder}/info/logo.png` : "",
    nativeSymbol: chain.nativeCurrency.symbol,
    nativeName: chain.nativeCurrency.name,
    nativeDecimals: chain.nativeCurrency.decimals,
    rpc: entry.rpc,
  };
}
