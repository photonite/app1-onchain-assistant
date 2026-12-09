import { decodeFunctionData, erc20Abi, getAddress, parseAbi, parseUnits, type Address, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import type { ChainInfo, SwapCard, TransferCard, WrapCard } from "@/lib/cards";
import { spendOf } from "@/lib/funds";
import { feeLabel, fmtRate, minimumOut, packedPath, SLIPPAGE_BPS } from "@/lib/onchain/swap";
import { encodeSwap, transferCall, wrapCall } from "@/lib/wallet";

const ACCOUNT = getAddress("0x71C7656EC7ab88b098defB751B7401B5f6d8976F");
const RECIPIENT = getAddress("0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
const USDC = getAddress("0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48");
const WETH = getAddress("0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2");
const DAI = getAddress("0x6B175474E89094C44Da98b954EedeAC495271d0F");
const ROUTER = getAddress("0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45");

const chain: ChainInfo = {
  key: "ethereum", name: "Ethereum", id: 1, explorer: "https://etherscan.io", explorerName: "Etherscan", icon: "",
  nativeSymbol: "ETH", nativeName: "Ether", nativeDecimals: 18, rpc: "https://example.invalid",
};

const routerAbi = parseAbi([
  "struct ExactInputSingleParams { address tokenIn; address tokenOut; uint24 fee; address recipient; uint256 amountIn; uint256 amountOutMinimum; uint160 sqrtPriceLimitX96; }",
  "struct ExactInputParams { bytes path; address recipient; uint256 amountIn; uint256 amountOutMinimum; }",
  "function exactInputSingle(ExactInputSingleParams params) payable returns (uint256 amountOut)",
  "function exactInput(ExactInputParams params) payable returns (uint256 amountOut)",
  "function unwrapWETH9(uint256 amountMinimum, address recipient) payable",
  "function multicall(bytes[] data) payable returns (bytes[] results)",
]);

const swapCard = (exec: Partial<SwapCard["exec"]>): SwapCard => ({
  type: "swap", chain,
  tokenIn: { symbol: "USDC", decimals: 6, address: USDC },
  tokenOut: { symbol: "DAI", decimals: 18, address: DAI },
  amountIn: "100", amountOut: "99.9", minOut: "99.4", slippage: "0.5%", rate: "", route: "", flags: [],
  exec: {
    router: ROUTER, wrappedNative: WETH, tokenIn: USDC, tokenOut: DAI, kind: "single", fee: 500,
    amountInRaw: "100000000", minOutRaw: "99400000000000000000", nativeIn: false, nativeOut: false, ...exec,
  },
});

describe("minimumOut (slippage)", () => {
  it("is 99.5% of the quote", () => {
    expect(SLIPPAGE_BPS).toBe(50);
    expect(minimumOut(BigInt(1_000_000))).toBe(BigInt(995_000));
  });

  it("rounds down, never up", () => {
    expect(minimumOut(BigInt(101))).toBe(BigInt(100)); // 100.495 -> 100
    expect(minimumOut(BigInt(1))).toBe(BigInt(0));
  });

  it("never exceeds the quote", () => {
    for (const q of [BigInt(0), BigInt(7), BigInt(10) ** BigInt(30)]) expect(minimumOut(q) <= q).toBe(true);
  });
});

describe("packedPath", () => {
  it("packs token, fee, token (20 + 3 + 20 bytes)", () => {
    const path = packedPath({ tokens: [USDC, DAI], fees: [500] });
    expect((path.length - 2) / 2).toBe(43);
    expect(path.toLowerCase()).toBe(`0x${USDC.slice(2)}${(500).toString(16).padStart(6, "0")}${DAI.slice(2)}`.toLowerCase());
  });

  it("packs a two-hop route (20 + 3 + 20 + 3 + 20 bytes)", () => {
    const path = packedPath({ tokens: [USDC, WETH, DAI], fees: [500, 3000] });
    expect((path.length - 2) / 2).toBe(66);
    expect(path.toLowerCase()).toContain(WETH.slice(2).toLowerCase());
  });
});

describe("encodeSwap", () => {
  it("single hop, ERC-20 in: exactInputSingle to the router, paying out to the user", () => {
    const tx = encodeSwap(swapCard({}), ACCOUNT);
    expect(tx.to).toBe(ROUTER);
    expect(tx.value).toBe(BigInt(0));
    const { functionName, args } = decodeFunctionData({ abi: routerAbi, data: tx.data });
    expect(functionName).toBe("exactInputSingle");
    expect(args![0]).toEqual({
      tokenIn: USDC, tokenOut: DAI, fee: 500, recipient: ACCOUNT,
      amountIn: BigInt(100_000_000), amountOutMinimum: BigInt("99400000000000000000"), sqrtPriceLimitX96: BigInt(0),
    });
  });

  it("multi hop: exactInput with the packed path and the card's minimum", () => {
    const path = packedPath({ tokens: [USDC, WETH, DAI], fees: [500, 3000] });
    const tx = encodeSwap(swapCard({ kind: "multi", fee: undefined, path }), ACCOUNT);
    const { functionName, args } = decodeFunctionData({ abi: routerAbi, data: tx.data });
    expect(functionName).toBe("exactInput");
    expect(args![0]).toEqual({ path, recipient: ACCOUNT, amountIn: BigInt(100_000_000), amountOutMinimum: BigInt("99400000000000000000") });
  });

  it("native in: sends the amount as value, with the wrapped token as tokenIn", () => {
    const tx = encodeSwap(swapCard({ nativeIn: true, tokenIn: WETH, amountInRaw: "1000000000000000000" }), ACCOUNT);
    expect(tx.value).toBe(BigInt("1000000000000000000"));
    const { args } = decodeFunctionData({ abi: routerAbi, data: tx.data });
    expect((args![0] as { tokenIn: Address }).tokenIn).toBe(WETH);
  });

  it("native out: swaps to the router, then unwraps to the user with the same minimum", () => {
    const tx = encodeSwap(swapCard({ nativeOut: true, tokenOut: WETH }), ACCOUNT);
    expect(tx.value).toBe(BigInt(0));
    const outer = decodeFunctionData({ abi: routerAbi, data: tx.data });
    expect(outer.functionName).toBe("multicall");
    const [swapData, unwrapData] = (outer.args![0] as Hex[]);
    const swap = decodeFunctionData({ abi: routerAbi, data: swapData });
    expect((swap.args![0] as { recipient: Address }).recipient).toBe("0x0000000000000000000000000000000000000002"); // the router itself
    const unwrap = decodeFunctionData({ abi: routerAbi, data: unwrapData });
    expect(unwrap.functionName).toBe("unwrapWETH9");
    expect(unwrap.args).toEqual([BigInt("99400000000000000000"), ACCOUNT]);
  });

  it("never pays the output to anyone but the user (or the router, when unwrapping)", () => {
    for (const exec of [{}, { nativeIn: true }, { kind: "multi" as const, fee: undefined, path: packedPath({ tokens: [USDC, DAI], fees: [500] }) }]) {
      const { args } = decodeFunctionData({ abi: routerAbi, data: encodeSwap(swapCard(exec), ACCOUNT).data });
      expect((args![0] as { recipient: Address }).recipient).toBe(ACCOUNT);
    }
  });
});

describe("transferCall", () => {
  const card = (token: TransferCard["token"], amount: string): TransferCard => ({ type: "transfer", chain, to: RECIPIENT.toLowerCase(), token, amount, flags: [] });

  it("ERC-20: transfer(to, amount) on the token contract, no value", () => {
    const call = transferCall(card({ symbol: "USDC", decimals: 6, address: USDC }, "50.5"));
    expect(call.to).toBe(USDC);
    expect(call.value).toBeUndefined();
    const { functionName, args } = decodeFunctionData({ abi: erc20Abi, data: call.data! });
    expect(functionName).toBe("transfer");
    expect(args).toEqual([RECIPIENT, parseUnits("50.5", 6)]);
  });

  it("native coin: a plain send to the recipient carrying the value", () => {
    const call = transferCall(card({ symbol: "ETH", decimals: 18 }, "0.01"));
    expect(call).toEqual({ to: RECIPIENT, value: parseUnits("0.01", 18) });
  });
});

describe("wrapCall", () => {
  const card = (mode: "wrap" | "unwrap"): WrapCard => ({
    type: "wrap", mode, chain, tokenIn: { symbol: "ETH", decimals: 18 }, tokenOut: { symbol: "WETH", decimals: 18, address: WETH },
    amount: "2", flags: [], exec: { contract: WETH, amountRaw: parseUnits("2", 18).toString() },
  });
  const wrappedAbi = parseAbi(["function deposit() payable", "function withdraw(uint256 wad)"]);

  it("wrap: deposit() on the wrapped token, carrying the amount as value", () => {
    const call = wrapCall(card("wrap"));
    expect(call.to).toBe(WETH);
    expect(call.value).toBe(parseUnits("2", 18));
    expect(decodeFunctionData({ abi: wrappedAbi, data: call.data! }).functionName).toBe("deposit");
  });

  it("unwrap: withdraw(amount), no value", () => {
    const call = wrapCall(card("unwrap"));
    expect(call.value).toBeUndefined();
    const { functionName, args } = decodeFunctionData({ abi: wrappedAbi, data: call.data! });
    expect(functionName).toBe("withdraw");
    expect(args).toEqual([parseUnits("2", 18)]);
  });
});

describe("spendOf (what a card takes from the wallet)", () => {
  it("native transfer spends the coin", () => {
    const s = spendOf({ type: "transfer", chain, to: RECIPIENT, token: { symbol: "ETH" }, amount: "0.5", flags: [] });
    expect(s).toMatchObject({ token: { symbol: "ETH", decimals: 18 }, raw: parseUnits("0.5", 18) });
  });

  it("ERC-20 transfer spends the token, with its own decimals", () => {
    const s = spendOf({ type: "transfer", chain, to: RECIPIENT, token: { symbol: "USDC", decimals: 6, address: USDC }, amount: "12.5", flags: [] });
    expect(s.raw).toBe(parseUnits("12.5", 6));
  });

  it("swap spends exactly the card's raw input; selling the native coin spends the coin", () => {
    expect(spendOf(swapCard({})).raw).toBe(BigInt(100_000_000));
    expect(spendOf(swapCard({ nativeIn: true, amountInRaw: "5" })).token.symbol).toBe("ETH");
  });

  it("wrap spends the native coin; unwrap spends the wrapped token", () => {
    const base = { type: "wrap" as const, chain, tokenIn: { symbol: "ETH", decimals: 18 }, tokenOut: { symbol: "WETH", decimals: 18, address: WETH }, amount: "2", flags: [], exec: { contract: WETH, amountRaw: "2" } };
    expect(spendOf({ ...base, mode: "wrap" }).token.symbol).toBe("ETH");
    expect(spendOf({ ...base, mode: "unwrap", tokenIn: { symbol: "WETH", decimals: 18, address: WETH } }).token.address).toBe(WETH);
  });
});

describe("display helpers", () => {
  it("feeLabel shows the pool fee tier as a percentage", () => {
    expect(feeLabel(500)).toBe("0.05%");
    expect(feeLabel(3000)).toBe("0.3%");
    expect(feeLabel(10000)).toBe("1%");
  });

  it("fmtRate keeps fewer decimals for bigger numbers", () => {
    expect(fmtRate(parseUnits("3200.456", 6), 6)).toBe("3,200.46");
    expect(fmtRate(parseUnits("1.23456789", 18), 18)).toBe("1.2346");
    expect(fmtRate(parseUnits("0.000012345678", 18), 18)).toBe("0.00001235");
  });
});
