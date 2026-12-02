import { isAddressEqual, parseUnits } from "viem";
import type { RiskFlag, WrapCard } from "../cards";
import { toChainInfo, wrappedNativeOf } from "./registry";
import { client, makeFee, nativeToken, readErc20, UserInputError } from "./shared";
import type { ValidatedRequest } from "./validate";

// Gas for WETH9-style deposit() / withdraw().
const WRAP_GAS = BigInt(60000);
const UNWRAP_GAS = BigInt(50000);

export async function wrap(req: Extract<ValidatedRequest, { kind: "wrap" }>): Promise<WrapCard> {
  const { chain, mode, amount } = req;
  const wrapped = wrappedNativeOf(chain);
  if (!wrapped) {
    throw new UserInputError(`I don't know the wrapped version of ${chain.chain.nativeCurrency.symbol} on ${chain.chain.name} yet, so I can't wrap or unwrap there.`);
  }
  const c = client(chain);
  const native = nativeToken(chain);
  const wrappedInfo = await readErc20(c, chain, wrapped);
  if (!isAddressEqual(wrappedInfo.address as `0x${string}`, wrapped)) throw new UserInputError("Couldn't verify the wrapped token.");

  const decimals = native.decimals ?? 18;
  if ((amount.split(".")[1] ?? "").length > decimals) {
    throw new UserInputError(`${native.symbol} supports at most ${decimals} decimal places.`);
  }

  const flags: RiskFlag[] = [];
  if (mode === "wrap") {
    flags.push({
      level: "info",
      label: `Keep some ${native.symbol} for gas`,
      detail: `Network fees are paid in ${native.symbol}, so don't wrap your entire balance.`,
    });
  }

  const gasPrice = await c.getGasPrice();
  return {
    type: "wrap",
    mode,
    chain: toChainInfo(chain),
    tokenIn: mode === "wrap" ? native : wrappedInfo,
    tokenOut: mode === "wrap" ? wrappedInfo : native,
    amount,
    fee: await makeFee((mode === "wrap" ? WRAP_GAS : UNWRAP_GAS) * gasPrice, chain, true),
    flags,
    exec: { contract: wrapped, amountRaw: parseUnits(amount, decimals).toString() },
  };
}
