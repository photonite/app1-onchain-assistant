import { appendFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { LanguageModelUsage } from "ai";
import type { CallKind } from "./models";
import { costOf } from "./pricing";

// One JSON line per model call, plus one summary line per turn, so cost and latency can be
// measured and reported (see scripts/report.ts). Lines hold ids, counts, money and timings,
// never message text, addresses, transaction hashes or keys.
//
//   USAGE_LOG=<file path>   append lines to that file (scripted runs, local work)
//   USAGE_LOG=stdout        print lines (serverless logs, where the filesystem is read-only)
//   unset                   off
//
// This is independent of the free-tier limiter in usage.ts: it works when limits are off.

export type TraceContext = { conversationId: string; turnId: string };
export type CallStatus = "ok" | "error" | "aborted";

export type CallRecord = {
  event: "call";
  ts: string;
  conversationId: string;
  turnId: string;
  kind: CallKind;
  model: string;
  status: CallStatus;
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  costUsd: number | null; // null: unknown (model or rate not in the price table)
  latencyMs: number;
  ttftMs?: number; // streamed replies: time to the first chunk
  errorClass?: string; // the error's class name only, never its message
};

export type TurnRecord = {
  event: "turn";
  ts: string;
  conversationId: string;
  turnId: string;
  extractMs?: number;
  lookupMs?: number; // validation + on-chain lookup
  ttftMs?: number;
  totalMs?: number;
};

export type LogRecord = CallRecord | TurnRecord;

// ---- ids ---------------------------------------------------------------------------------

// Ids come from the browser: accept only short, plain ones so they can't carry anything else.
export function safeId(value: unknown, fallback = "unknown"): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(value)) return fallback;
  if (/^0x[0-9a-f]{40}$|^0x[0-9a-f]{64}$/i.test(value)) return fallback; // an address or hash is not an id
  return value;
}

export const NO_TRACE: TraceContext = { conversationId: "unknown", turnId: "unknown" };

// ---- sink --------------------------------------------------------------------------------

type Sink = (line: string) => void | Promise<void>;
let testSink: Sink | null | undefined; // undefined: use USAGE_LOG; null: off

// For tests: capture lines instead of writing them.
export function setLogSink(sink: Sink | null | undefined) {
  testSink = sink;
}

function destination(): string | undefined {
  return process.env.USAGE_LOG?.trim() || undefined;
}

export const loggingOn = () => testSink !== undefined ? testSink !== null : destination() !== undefined;

// Best effort: a logging problem must never reach the user's request.
export async function writeRecord(record: LogRecord): Promise<void> {
  try {
    const line = JSON.stringify(record);
    if (testSink !== undefined) return void (await testSink?.(line));
    const dest = destination();
    if (!dest) return;
    if (dest === "stdout") return void console.log(line);
    await mkdir(dirname(dest), { recursive: true });
    await appendFile(dest, `${line}\n`);
  } catch {
    // ignore
  }
}

// ---- recording a call --------------------------------------------------------------------

export type CallMeta = { kind: CallKind; model: string; trace: TraceContext };

export function usageFrom(usage: LanguageModelUsage | undefined) {
  return {
    inputTokens: usage?.inputTokens,
    outputTokens: usage?.outputTokens,
    cacheReadTokens: usage?.inputTokenDetails?.cacheReadTokens,
    cacheWriteTokens: usage?.inputTokenDetails?.cacheWriteTokens,
  };
}

const errorClassOf = (error: unknown) => (error instanceof Error ? error.name : typeof error);

function callRecord(meta: CallMeta, status: CallStatus, latencyMs: number, usage: LanguageModelUsage | undefined, extra: Partial<CallRecord> = {}): CallRecord {
  const tokens = usageFrom(usage);
  return {
    event: "call",
    ts: new Date().toISOString(),
    conversationId: meta.trace.conversationId,
    turnId: meta.trace.turnId,
    kind: meta.kind,
    model: meta.model,
    status,
    ...tokens,
    costUsd: usage ? costOf(meta.model, tokens) : null,
    latencyMs: Math.round(latencyMs),
    ...extra,
  };
}

// Wrap a non-streaming call (generateText): records latency, tokens, cost and status, and
// re-throws whatever the call threw.
export async function trackCall<T extends { usage: LanguageModelUsage }>(meta: CallMeta, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    const result = await run();
    await writeRecord(callRecord(meta, "ok", performance.now() - start, result.usage));
    return result;
  } catch (error) {
    await writeRecord(callRecord(meta, "error", performance.now() - start, undefined, { errorClass: errorClassOf(error) }));
    throw error;
  }
}

// For a streamed call (streamText): spread `callbacks` into its options, then call `finish`
// once the final usage is known (or undefined if it never arrives).
export function trackStream(meta: CallMeta) {
  const start = performance.now();
  let ttftMs: number | undefined;
  let aborted = false;
  let errorClass: string | undefined;
  let done = false;
  return {
    callbacks: {
      onChunk: () => {
        ttftMs ??= Math.round(performance.now() - start);
      },
      onAbort: () => {
        aborted = true;
      },
      onError: ({ error }: { error: unknown }) => {
        errorClass = errorClassOf(error);
      },
    },
    ttft: () => ttftMs,
    async finish(usage: LanguageModelUsage | undefined): Promise<void> {
      if (done) return;
      done = true;
      const status: CallStatus = errorClass ? "error" : aborted ? "aborted" : "ok";
      await writeRecord(callRecord(meta, status, performance.now() - start, usage, { ttftMs, errorClass }));
    },
  };
}

// ---- recording a turn --------------------------------------------------------------------

// Marks the stages of one chat request: extraction, validation + lookup, reply.
export function turnTimer(trace: TraceContext) {
  const start = performance.now();
  const marks: Partial<Record<"extractMs" | "lookupMs" | "ttftMs", number>> = {};
  let last = start;
  return {
    // Time since the previous stage ended.
    stage(name: "extractMs" | "lookupMs") {
      const now = performance.now();
      marks[name] = Math.round(now - last);
      last = now;
    },
    replyStart() {
      marks.ttftMs = Math.round(performance.now() - start);
    },
    async finish(): Promise<void> {
      await writeRecord({
        event: "turn",
        ts: new Date().toISOString(),
        conversationId: trace.conversationId,
        turnId: trace.turnId,
        ...marks,
        totalMs: Math.round(performance.now() - start),
      });
    },
  };
}
