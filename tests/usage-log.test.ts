import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LanguageModelUsage } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loggingOn, safeId, setLogSink, trackCall, trackStream, turnTimer, writeRecord, type CallRecord, type TurnRecord } from "@/lib/usage-log";

const usage = (over: Partial<LanguageModelUsage> = {}): LanguageModelUsage => ({
  inputTokens: 2000,
  inputTokenDetails: { noCacheTokens: 2000, cacheReadTokens: 0, cacheWriteTokens: 0 },
  outputTokens: 500,
  outputTokenDetails: { textTokens: 500, reasoningTokens: 0 },
  totalTokens: 2500,
  ...over,
});

const trace = { conversationId: "conv-1", turnId: "msg-1" };
let lines: string[];
const records = () => lines.map((l) => JSON.parse(l) as CallRecord | TurnRecord);

const saved = { log: process.env.USAGE_LOG, limits: process.env.USAGE_LIMITS };
beforeEach(() => {
  lines = [];
  setLogSink((line) => void lines.push(line));
});
afterEach(() => {
  setLogSink(undefined);
  for (const [k, v] of [["USAGE_LOG", saved.log], ["USAGE_LIMITS", saved.limits]] as const) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  vi.restoreAllMocks();
});

describe("trackCall", () => {
  it("writes one line with kind, model, tokens, cost and latency", async () => {
    const result = await trackCall({ kind: "extract", model: "claude-opus-5-5", trace }, async () => ({ usage: usage() }));
    expect(result.usage.totalTokens).toBe(2500);
    expect(lines).toHaveLength(1);
    const r = records()[0] as CallRecord;
    expect(r).toMatchObject({
      event: "call", conversationId: "conv-1", turnId: "msg-1", kind: "extract", model: "claude-opus-5-5", status: "ok",
      inputTokens: 2000, outputTokens: 500,
    });
    expect(r.costUsd).toBeCloseTo((2000 * 4 + 500 * 20) / 1e6);
    expect(r.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("records an unknown cost for a model that is not in the price table", async () => {
    await trackCall({ kind: "chat", model: "claude-not-priced", trace }, async () => ({ usage: usage() }));
    expect((records()[0] as CallRecord).costUsd).toBeNull();
  });

  it("records a failed call with its class name, and re-throws", async () => {
    class Boom extends Error {
      override name = "BoomError";
    }
    await expect(trackCall({ kind: "title", model: "claude-opus-5-5", trace }, async () => { throw new Boom("secret message 0xabc"); })).rejects.toThrow("secret message");
    const r = records()[0] as CallRecord;
    expect(r).toMatchObject({ status: "error", errorClass: "BoomError", kind: "title" });
    expect(lines[0]).not.toContain("secret message");
  });

  it("never writes message text, addresses or hashes", async () => {
    const secret = "send 1 ETH to 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
    await trackCall({ kind: "chat", model: "claude-opus-5-5", trace }, async () => ({ usage: usage(), text: secret, prompt: secret }));
    expect(lines[0]).not.toContain("0xd8dA");
    expect(lines[0]).not.toContain("send 1 ETH");
    const allowed = new Set(["event", "ts", "conversationId", "turnId", "kind", "model", "status", "inputTokens", "outputTokens", "cacheReadTokens", "cacheWriteTokens", "costUsd", "latencyMs", "ttftMs", "errorClass"]);
    for (const key of Object.keys(records()[0])) expect(allowed.has(key), key).toBe(true);
  });

  it("prices cached tokens separately", async () => {
    await trackCall({ kind: "chat", model: "claude-opus-5-5", trace }, async () => ({
      usage: usage({ inputTokens: 1_000_000, inputTokenDetails: { noCacheTokens: 100_000, cacheReadTokens: 900_000, cacheWriteTokens: 0 }, outputTokens: 0 }),
    }));
    const r = records()[0] as CallRecord;
    expect(r.cacheReadTokens).toBe(900_000);
    expect(r.costUsd).toBeCloseTo(0.4 + 0.18);
  });
});

describe("trackStream", () => {
  it("records time to first chunk, tokens and status ok", async () => {
    const t = trackStream({ kind: "chat", model: "claude-opus-5-5", trace });
    expect(t.ttft()).toBeUndefined();
    t.callbacks.onChunk();
    expect(t.ttft()).toBeGreaterThanOrEqual(0);
    await t.finish(usage());
    expect(records()[0]).toMatchObject({ kind: "chat", status: "ok", outputTokens: 500 });
    expect((records()[0] as CallRecord).ttftMs).toBeGreaterThanOrEqual(0);
  });

  it("keeps the first chunk's time", async () => {
    const t = trackStream({ kind: "chat", model: "claude-opus-5-5", trace });
    t.callbacks.onChunk();
    const first = t.ttft();
    await new Promise((r) => setTimeout(r, 15));
    t.callbacks.onChunk();
    expect(t.ttft()).toBe(first);
  });

  it("records a stopped reply as aborted, even with no usage", async () => {
    const t = trackStream({ kind: "chat", model: "claude-opus-5-5", trace });
    t.callbacks.onAbort();
    await t.finish(undefined);
    expect(records()[0]).toMatchObject({ status: "aborted", costUsd: null });
  });

  it("records a failed stream with the error's class name only", async () => {
    const t = trackStream({ kind: "chat", model: "claude-opus-5-5", trace });
    t.callbacks.onError({ error: new TypeError("private text") });
    await t.finish(undefined);
    expect(records()[0]).toMatchObject({ status: "error", errorClass: "TypeError" });
    expect(lines[0]).not.toContain("private text");
  });

  it("writes only once", async () => {
    const t = trackStream({ kind: "chat", model: "claude-opus-5-5", trace });
    await t.finish(usage());
    await t.finish(usage());
    expect(lines).toHaveLength(1);
  });
});

describe("turnTimer", () => {
  it("writes one summary line with stage timings", async () => {
    const t = turnTimer(trace);
    t.stage("extractMs");
    t.stage("lookupMs");
    t.replyStart();
    await t.finish();
    const r = records()[0] as TurnRecord;
    expect(r).toMatchObject({ event: "turn", conversationId: "conv-1", turnId: "msg-1" });
    for (const k of ["extractMs", "lookupMs", "ttftMs", "totalMs"] as const) {
      expect(r[k], k).toBeGreaterThanOrEqual(0);
    }
    expect(r.totalMs!).toBeGreaterThanOrEqual(r.ttftMs!);
  });
});

describe("destinations", () => {
  beforeEach(() => setLogSink(undefined));

  it("is off by default", async () => {
    delete process.env.USAGE_LOG;
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(loggingOn()).toBe(false);
    await trackCall({ kind: "chat", model: "claude-opus-5-5", trace }, async () => ({ usage: usage() }));
    expect(spy).not.toHaveBeenCalled();
  });

  it("prints JSON lines for USAGE_LOG=stdout", async () => {
    process.env.USAGE_LOG = "stdout";
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    await trackCall({ kind: "chat", model: "claude-opus-5-5", trace }, async () => ({ usage: usage() }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(spy.mock.calls[0][0] as string)).toMatchObject({ event: "call", kind: "chat" });
  });

  it("appends lines to a file, creating folders", async () => {
    const dir = await mkdtemp(join(tmpdir(), "usage-log-"));
    process.env.USAGE_LOG = join(dir, "nested", "usage.jsonl");
    await trackCall({ kind: "chat", model: "claude-opus-5-5", trace }, async () => ({ usage: usage() }));
    await trackCall({ kind: "title", model: "claude-opus-5-5", trace }, async () => ({ usage: usage() }));
    const written = (await readFile(process.env.USAGE_LOG, "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    expect(written.map((r) => r.kind)).toEqual(["chat", "title"]);
  });

  it("a write failure never reaches the caller", async () => {
    const dir = await mkdtemp(join(tmpdir(), "usage-log-"));
    await writeFile(join(dir, "file"), "x");
    process.env.USAGE_LOG = join(dir, "file", "cannot", "usage.jsonl"); // a file where a folder is needed
    await expect(writeRecord({ event: "turn", ts: "", conversationId: "a", turnId: "b" })).resolves.toBeUndefined();
    const result = await trackCall({ kind: "chat", model: "claude-opus-5-5", trace }, async () => ({ usage: usage() }));
    expect(result.usage.totalTokens).toBe(2500);
  });

  it("still logs when free-tier limits are off", async () => {
    process.env.USAGE_LIMITS = "off";
    process.env.USAGE_LOG = "stdout";
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    await trackCall({ kind: "chat", model: "claude-opus-5-5", trace }, async () => ({ usage: usage() }));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe("safeId", () => {
  it("accepts short plain ids", () => {
    expect(safeId("abc-123_X")).toBe("abc-123_X");
    expect(safeId("a".repeat(64))).toBe("a".repeat(64));
  });

  it("replaces anything else with unknown", () => {
    for (const bad of [undefined, null, 42, "", "a".repeat(65), "has space", "semi;colon", "new\nline", "../etc", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045?q=1", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", `0x${"ab".repeat(32)}`]) {
      expect(safeId(bad), String(bad)).toBe("unknown");
    }
  });
});
