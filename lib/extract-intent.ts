import { anthropic } from "@ai-sdk/anthropic";
import { generateText, NoOutputGeneratedError, Output } from "ai";
import { z } from "zod";
import { extractIntentConfig } from "./config";
import { modelFor } from "./models";
import { NO_TRACE, trackCall, type TraceContext } from "./usage-log";
import { buildExtractPrompt, type WalletInfo } from "./prompts";

// Field order matters: the model fills these in order, so the things a sentence
// names first (token, then the amount of it) come before the details derived from them.
export const intentSchema = z.object({
  intent: z
    .enum(["check_balance", "token_price", "swap", "estimate_swap", "transfer", "tx_status", "switch_chain", "wrap", "unwrap", "name_lookup", "other"])
    .describe("What the user wants to do"),
  name: z
    .string()
    .optional()
    .describe("For name lookups: the ENS name to resolve to an address, exactly as written (e.g. vitalik.eth)"),
  token: z
    .string()
    .optional()
    .describe("Token symbol or contract address (any token), only if the user names ONE specific token. For swaps this is the token to SELL. Omit when they ask for all/overall balances."),
  toToken: z
    .string()
    .optional()
    .describe("For swaps: the symbol or contract address of the token to BUY"),
  amount: z
    .string()
    .optional()
    .describe("The quantity of `token` that is stated, as a plain number like 1.5 (no commas or symbols). E.g. '1' in 'swap 1 ETH', '50' in 'send 50 USDC'"),
  amountIs: z
    .enum(["pay", "receive"])
    .optional()
    .describe("For estimate_swap only: whether `amount` is what the user would PAY (of `token`) or wants to RECEIVE (of `toToken`). Default pay."),
  chain: z
    .string()
    .optional()
    .describe("Any blockchain name (Ethereum, Base, Fantom, zkSync...) or numeric chain ID, only if mentioned or clearly implied"),
  address: z
    .string()
    .optional()
    .describe("Wallet or contract address exactly as written, or an ENS name (like vitalik.eth) used in place of one, only if present"),
  recipient: z
    .string()
    .optional()
    .describe("Destination address for a transfer, exactly as written, or an ENS name used in place of one, only if present"),
  txHash: z
    .string()
    .optional()
    .describe("Transaction hash exactly as written, only if present"),
  requestedData: z
    .array(z.string())
    .optional()
    .describe("Data the user is asking for, e.g. balance, price, transaction history"),
  ownWallet: z
    .boolean()
    .optional()
    .describe("True when the user refers to their OWN wallet (e.g. 'my balance', 'my wallet', 'my USDC') instead of naming an address"),
  clarification: z
    .string()
    .optional()
    .describe(
      "Short, friendly question asking the user for required details that are missing or ambiguous. Omit if the request is complete or clear.",
    ),
});

export type ExtractedIntent = z.infer<typeof intentSchema>;

// Output.object validates the model's JSON against the Zod schema and throws
// if it doesn't conform.
// `conversation` is the recent transcript (or a single question), so replies to a
// clarifying question are interpreted together with what was asked before.
export async function extractIntent(
  conversation: string,
  wallet?: WalletInfo,
  onUsage?: (tokens: number) => void,
  trace: TraceContext = NO_TRACE,
): Promise<ExtractedIntent> {
  const model = modelFor("extract");
  let output: ExtractedIntent;
  let usage;
  try {
    ({ output, usage } = await trackCall({ kind: "extract", model, trace }, () =>
      generateText({
        model: anthropic(model),
        ...extractIntentConfig(model),
        output: Output.object({ schema: intentSchema }),
        system: buildExtractPrompt(wallet),
        prompt: conversation,
      }),
    ));
  } catch (error) {
    // The model declined in plain text instead of returning the structure (forced tool use
    // isn't available on this model): that is general conversation, not a failure.
    if (NoOutputGeneratedError.isInstance(error)) return { intent: "other" };
    throw error;
  }
  onUsage?.(usage.totalTokens ?? 0);
  return groundIntent(output, conversation);
}

// Guard against hallucinated values: they must appear verbatim in the conversation.
export function groundIntent(output: ExtractedIntent, conversation: string): ExtractedIntent {
  const grounded = { ...output };
  if (grounded.address && !conversation.includes(grounded.address)) grounded.address = undefined;
  if (grounded.name && !conversation.toLowerCase().includes(grounded.name.toLowerCase())) grounded.name = undefined;
  if (grounded.recipient && !conversation.includes(grounded.recipient)) grounded.recipient = undefined;
  if (grounded.txHash && !conversation.includes(grounded.txHash)) grounded.txHash = undefined;
  return grounded;
}

export function hasUsefulInfo(e: ExtractedIntent): boolean {
  return Boolean(e.address || e.name || e.recipient || e.txHash || e.token || e.chain || e.requestedData?.length);
}

// Only actionable intents can be blocked on missing details; general chat never is.
export function needsClarification(e: ExtractedIntent): string | undefined {
  return e.intent !== "other" ? e.clarification?.trim() || undefined : undefined;
}
