import { anthropic } from "@ai-sdk/anthropic";
import { getAddress, isAddress, type Address } from "viem";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from "ai";
import { chatConfig } from "@/lib/config";
import { modelFor, modelsInUse } from "@/lib/models";
import { friendlyErrorMessage } from "@/lib/errors";
import { extractIntent, hasUsefulInfo, needsClarification } from "@/lib/extract-intent";
import { checkFunds } from "@/lib/funds";
import { runQuery } from "@/lib/onchain/queries";
import { UserInputError, validateExtraction } from "@/lib/onchain/validate";
import { executionNote, executionTransactions } from "@/lib/execution";
import { entryById } from "@/lib/onchain/chains-server";
import { buildChatSystemPrompt, type OnchainContext } from "@/lib/prompts";
import type { ChatMessage } from "@/lib/types";
import { callerFrom, checkQuota, quotaResponse, recordUsage } from "@/lib/usage";
import { safeId, trackStream, turnTimer } from "@/lib/usage-log";

export const maxDuration = 60;

// The browser sends its connected wallet with each request. It's only used for
// read-only lookups, but never trust the shape.
function parseWallet(raw: unknown) {
  const w = raw as { address?: unknown; chainId?: unknown } | null | undefined;
  if (typeof w?.address !== "string" || !isAddress(w.address, { strict: false }) || typeof w.chainId !== "number") return undefined;
  return { address: getAddress(w.address), chainName: entryById(w.chainId)?.chain.name };
}

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY is not set. Add it to .env.local.");
    return new Response(
      "The assistant is unavailable right now. Please try again later.",
      { status: 500 },
    );
  }

  const { id, messages, wallet: rawWallet }: { id?: unknown; messages: ChatMessage[]; wallet?: unknown } = await req.json();
  const wallet = parseWallet(rawWallet);

  // Free tier: a daily budget of requests and tokens per IP address and wallet.
  const caller = callerFrom(req, wallet?.address);
  const quota = await checkQuota(caller);
  if (!quota.ok) return quotaResponse(quota);
  await recordUsage(caller, { requests: 1 });
  const meter = (tokens: number) => void recordUsage(caller, { tokens });

  // Thinking blocks are cryptographically bound to the system prompt they were
  // created with, and ours changes every turn (extraction + on-chain context),
  // so replaying them makes Anthropic reject the request. Nothing needs them.
  // Transactions the user executed from cards become plain-text notes, so the model
  // knows their hashes and outcomes in later turns.
  const history = messages.map((m) => ({
    ...m,
    parts: m.parts.flatMap((p) =>
      p.type === "reasoning" ? [] : p.type === "data-execution" ? [{ type: "text" as const, text: executionNote(p.data) }] : [p],
    ),
  }));

  // Recent transcript, so a reply to a clarifying question keeps its context.
  const conversation = messages
    .slice(-6)
    .map((m) => {
      const text = m.parts
        .flatMap((p) => (p.type === "text" ? [p.text] : p.type === "data-execution" ? [executionNote(p.data)] : []))
        .join("\n");
      return `${m.role === "user" ? "User" : "Assistant"}: ${text}`;
    })
    .join("\n\n");

  // Ids only (never content) tie this turn's log lines together; see lib/usage-log.ts.
  const trace = { conversationId: safeId(id), turnId: safeId(messages.findLast((m) => m.role === "user")?.id) };
  const timer = turnTimer(trace);

  const stream = createUIMessageStream<ChatMessage>({
    onError: friendlyErrorMessage,
    execute: async ({ writer }) => {
      const sayAndFinish = (text: string, id: string) => {
        writer.write({ type: "text-start", id });
        writer.write({ type: "text-delta", id, delta: text });
        writer.write({ type: "text-end", id });
        writer.write({ type: "finish" });
        void timer.finish();
      };

      writer.write({ type: "start" });
      // Which models produce this reply, so the interface can show it (and keep it if the config changes later).
      writer.write({ type: "data-models", data: modelsInUse() });

      // Step 1: extract intent before answering. Failure here must not block the answer.
      let extraction;
      try {
        extraction = messages.length ? await extractIntent(conversation, wallet, meter, trace) : undefined;
      } catch (error) {
        console.error("Intent extraction failed:", error);
      }

      timer.stage("extractMs");

      // "What's my ENS name?": look up the connected wallet's address.
      if (extraction?.intent === "name_lookup" && extraction.ownWallet && !extraction.address && !extraction.name) {
        if (!wallet) {
          sayAndFinish("Connect your wallet (top right) and I'll look up your ENS name, or give me an address or name to look up.", "connect-wallet");
          return;
        }
        extraction = { ...extraction, address: wallet.address, clarification: undefined };
      }

      // "My balance": use the connected wallet and its network (unless a chain was named).
      if (extraction?.intent === "check_balance" && extraction.ownWallet && !extraction.address) {
        if (!wallet) {
          sayAndFinish("Connect your wallet (top right) and I'll check your balance, or paste an address you'd like me to look up.", "connect-wallet");
          return;
        }
        const chain = extraction.chain ?? wallet.chainName;
        if (!chain) {
          sayAndFinish(
            "I don't recognise the network your wallet is on. Switch networks in your wallet, or tell me which chain to check.",
            "unsupported-network",
          );
          return;
        }
        extraction = { ...extraction, address: wallet.address, chain, clarification: undefined };
      }

      // "My last transaction": fall back to the most recent transaction the user executed.
      if (extraction?.intent === "tx_status") {
        let latest;
        for (const m of [...messages].reverse()) {
          latest = m.parts.findLast((p) => p.type === "data-execution")?.data;
          if (latest) break;
        }
        const known = latest ? executionTransactions(latest) : [];
        const named = extraction.txHash?.toLowerCase();
        if (latest && known.length && (!named || known.some((t) => t.hash.toLowerCase() === named))) {
          extraction = { ...extraction, txHash: extraction.txHash ?? known.at(-1)!.hash, chain: extraction.chain ?? latest.chain, clarification: undefined };
        }
      }

      // No chain named: use the connected wallet's network for balances, transfers and swaps.
      if (
        extraction && wallet?.chainName && !extraction.chain &&
        (["check_balance", "token_price", "transfer", "swap", "estimate_swap", "wrap", "unwrap"] as string[]).includes(extraction.intent)
      ) {
        extraction = {
          ...extraction,
          chain: wallet.chainName,
          clarification: extraction.clarification && /chain|network/i.test(extraction.clarification) ? undefined : extraction.clarification,
        };
      }

      if (extraction && hasUsefulInfo(extraction)) {
        writer.write({ type: "data-extraction", data: extraction });
      }

      // Missing or ambiguous input: ask the user instead of answering.
      const clarification = extraction && needsClarification(extraction);
      if (clarification) {
        sayAndFinish(clarification, "clarification");
        return;
      }

      // Validate the extracted input before touching any RPC.
      let onchain: OnchainContext | undefined;
      if (extraction) {
        const { issues, request, note } = await validateExtraction(extraction);
        if (issues.length) {
          const list = issues.map((i) => `- ${i}`).join("\n");
          sayAndFinish(`I can't run that yet:\n\n${list}\n\nPlease correct it and try again.`, "validation");
          return;
        }
        onchain = { note };
        if (request) {
          try {
            const result = await runQuery(request);
            writer.write({ type: "data-onchain", data: result });
            onchain = { result };
            // Transfers, swaps and wraps spend the connected wallet's funds: tell the reply whether it can afford them.
            if (wallet && (result.type === "transfer" || result.type === "swap" || result.type === "wrap")) {
              onchain.funds = (await checkFunds(result, wallet.address as Address))?.summary;
            }
          } catch (error) {
            if (error instanceof UserInputError) {
              sayAndFinish(`I can't run that yet:\n\n- ${error.message}\n\nPlease correct it and try again.`, "validation");
              return;
            }
            console.error("On-chain lookup failed:", error);
            onchain = {
              note: "The live on-chain lookup failed (network or RPC error, or the contract isn't readable). Tell the user it failed and to try again; don't guess the data.",
            };
          }
        }
      }

      timer.stage("lookupMs");

      // Step 2: answer, with the extracted details as extra context.
      const chatModel = modelFor("chat");
      const call = trackStream({ kind: "chat", model: chatModel, trace });
      const result = streamText({
        model: anthropic(chatModel),
        ...chatConfig(chatModel),
        ...call.callbacks,
        onChunk: () => {
          if (call.ttft() === undefined) timer.replyStart();
          call.callbacks.onChunk();
        },
        abortSignal: req.signal, // cancel the Claude request when the client stops/disconnects
        system: buildChatSystemPrompt(extraction, onchain, wallet),
        messages: await convertToModelMessages(history),
      });

      // Count the reply's tokens once it finishes (a stopped reply may not report any).
      void Promise.resolve(result.totalUsage)
        .then(async (usage) => {
          meter(usage.totalTokens ?? 0);
          await call.finish(usage);
        })
        .catch(() => call.finish(undefined))
        .finally(() => timer.finish());

      writer.merge(
        toUIMessageStream({
          stream: result.stream,
          sendStart: false,
          onError: friendlyErrorMessage,
        }),
      );
    },
  });

  return createUIMessageStreamResponse({ stream });
}
