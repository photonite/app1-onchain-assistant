import { describe, expect, it } from "vitest";
import { replyHistory, replyRequest } from "@/lib/reply";
import type { ChatMessage } from "@/lib/types";

const card = { type: "price", symbol: "ETH", usd: 3000 } as never;
const messages: ChatMessage[] = [
  { id: "u1", role: "user", parts: [{ type: "text", text: "price of ETH" }] },
  {
    id: "a1",
    role: "assistant",
    parts: [
      { type: "reasoning", text: "thinking" },
      { type: "text", text: "ETH is about $3,000." },
      {
        type: "data-execution",
        data: { cardIndex: 0, kind: "transfer", status: "success", summary: "Transfer of 1 ETH", chain: "Ethereum", chainId: 1 },
      },
    ],
  },
  { id: "u2", role: "user", parts: [{ type: "text", text: "and BTC?" }] },
];

describe("replyHistory", () => {
  it("drops reasoning and turns executed actions into plain text", () => {
    const parts = replyHistory(messages)[1].parts;
    expect(parts.map((p) => p.type)).toEqual(["text", "text"]);
    expect(JSON.stringify(parts)).toContain("Transfer of 1 ETH");
  });

  it("does not change the original messages", () => {
    replyHistory(messages);
    expect(messages[1].parts.map((p) => p.type)).toContain("reasoning");
  });
});

describe("replyRequest", () => {
  it("builds the same request for any caller: model, settings, system prompt and messages", async () => {
    const req = await replyRequest({
      model: "claude-sonnet-5-5",
      extraction: { intent: "token_price", token: "BTC" },
      onchain: { result: card },
      messages,
    });
    expect(req.model.modelId).toBe("claude-sonnet-5-5");
    expect(req.maxOutputTokens).toBe(4096);
    expect(req.system).toContain('"symbol":"ETH"'); // the card's data reaches the prompt
    expect(req.system).toContain('"token":"BTC"'); // and the extraction
    expect(req.messages.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(JSON.stringify(req.messages)).not.toContain("thinking");
  });
});

describe("the reply prompt describes what the app can look up", () => {
  it("names balance, transaction and token lookups, for any address", async () => {
    const { system } = await replyRequest({ model: "claude-sonnet-5-5", messages });
    expect(system).toMatch(/balances of any address/);
    expect(system).toMatch(/anyone else's/);
    expect(system).toMatch(/status and details of a transaction/);
    expect(system).toMatch(/token info/);
  });

  it("keeps the honest wording for failed lookups and separates it from 'none ran'", async () => {
    const { system } = await replyRequest({ model: "claude-sonnet-5-5", messages });
    expect(system).toMatch(/say you couldn't fetch it/);
    expect(system).toMatch(/didn't run one/);
  });
});
