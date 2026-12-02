import { createHash } from "node:crypto";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

// Free-tier limits: each caller (IP address and, when sent, connected wallet) gets
// a daily budget of requests and model tokens, so new users can try the app
// without it costing the operator much.
//
// Counters live in Upstash Redis (via @upstash/ratelimit; the Vercel KV
// integration works too) when configured, which is needed on serverless where
// instances don't share memory. Windows are fixed to the UTC day. Without Redis
// they fall back to process memory (a rolling 24 hours from first use): fine for
// local development, only best-effort on Vercel.
//
// The wallet address is claimed by the browser and not signed, so it can be
// spoofed; the IP limit is the real backstop.

const DAY_SECONDS = 24 * 60 * 60;

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

export const LIMITS = {
  get requests() {
    return envInt("FREE_REQUESTS_PER_DAY", 15);
  },
  get tokens() {
    return envInt("FREE_TOKENS_PER_DAY", 100_000);
  },
  get enabled() {
    return process.env.USAGE_LIMITS !== "off";
  },
};

export type Caller = { keys: string[] };

const hash = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 32);

// Vercel sets x-forwarded-for itself, so its first entry can't be forged by the client.
function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || req.headers.get("x-real-ip") || "unknown";
}

export function callerFrom(req: Request, wallet?: string): Caller {
  const keys = [`usage:ip:${hash(clientIp(req))}`];
  if (wallet) keys.push(`usage:wallet:${wallet.toLowerCase()}`);
  return { keys };
}

type Status = { over: boolean; resetsInSeconds: number };

interface Store {
  status(key: string): Promise<Status>;
  add(key: string, delta: { requests?: number; tokens?: number }): Promise<void>;
}

const memory = new Map<string, { requests: number; tokens: number; expires: number }>();

const memoryStore: Store = {
  async status(key) {
    const entry = memory.get(key);
    if (!entry || entry.expires <= Date.now()) {
      memory.delete(key);
      return { over: false, resetsInSeconds: DAY_SECONDS };
    }
    return {
      over: entry.requests >= LIMITS.requests || entry.tokens >= LIMITS.tokens,
      resetsInSeconds: Math.ceil((entry.expires - Date.now()) / 1000),
    };
  },
  async add(key, { requests = 0, tokens = 0 }) {
    const now = Date.now();
    let entry = memory.get(key);
    if (!entry || entry.expires <= now) {
      entry = { requests: 0, tokens: 0, expires: now + DAY_SECONDS * 1000 };
      memory.set(key, entry);
    }
    entry.requests += requests;
    entry.tokens += tokens;
    if (memory.size > 10_000) for (const [k, v] of memory) if (v.expires <= now) memory.delete(k);
  },
};

// Shared counters in Upstash Redis through @upstash/ratelimit: one fixed-window
// limiter for requests and one for tokens. Windows are aligned to the UTC day.
function redisStore(redis: Redis): Store {
  const requests = new Ratelimit({ redis, prefix: "usage:req", limiter: Ratelimit.fixedWindow(LIMITS.requests, "1 d") });
  const tokens = new Ratelimit({ redis, prefix: "usage:tok", limiter: Ratelimit.fixedWindow(LIMITS.tokens, "1 d") });
  return {
    async status(key) {
      const [r, t] = await Promise.all([requests.getRemaining(key), tokens.getRemaining(key)]);
      return {
        over: r.remaining <= 0 || t.remaining <= 0,
        resetsInSeconds: Math.max(1, Math.ceil((Math.min(r.reset, t.reset) - Date.now()) / 1000)),
      };
    },
    async add(key, { requests: r = 0, tokens: t = 0 }) {
      // `rate` consumes several units at once; going over the limit is still counted.
      await Promise.all([r ? requests.limit(key, { rate: r }) : undefined, t ? tokens.limit(key, { rate: t }) : undefined]);
    },
  };
}

let store: Store | undefined;
function getStore(): Store {
  if (store) return store;
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (url && token) {
    store = redisStore(new Redis({ url, token }));
  } else {
    if (process.env.VERCEL) {
      console.warn("Usage limits are stored in memory (no UPSTASH_REDIS_REST_URL / _TOKEN): they are per-instance and reset on cold starts.");
    }
    store = memoryStore;
  }
  return store;
}

export type Quota = { ok: true } | { ok: false; message: string; retryAfter: number };

function waitText(seconds: number): string {
  if (seconds < 3600) {
    const minutes = Math.max(1, Math.ceil(seconds / 60));
    return `in about ${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  }
  const hours = Math.ceil(seconds / 3600);
  return hours === 1 ? "in about an hour" : `in about ${hours} hours`;
}

// Is every caller identity still within its free budget? A store outage never
// blocks users (it's logged), since the limits protect cost, not security.
export async function checkQuota(caller: Caller): Promise<Quota> {
  if (!LIMITS.enabled) return { ok: true };
  try {
    const statuses = await Promise.all(caller.keys.map((k) => getStore().status(k)));
    const over = statuses.find((u) => u.over);
    if (!over) return { ok: true };
    return {
      ok: false,
      retryAfter: over.resetsInSeconds,
      message: `You've used today's free allowance for this demo. It resets ${waitText(over.resetsInSeconds)}.`,
    };
  } catch (error) {
    console.error("Usage check failed:", error);
    return { ok: true };
  }
}

// Charge requests and/or tokens to every identity of the caller. Never throws.
export async function recordUsage(caller: Caller, delta: { requests?: number; tokens?: number }): Promise<void> {
  if (!LIMITS.enabled || (!delta.requests && !delta.tokens)) return;
  try {
    await Promise.all(caller.keys.map((k) => getStore().add(k, delta)));
  } catch (error) {
    console.error("Usage recording failed:", error);
  }
}

export function quotaResponse(quota: Extract<Quota, { ok: false }>): Response {
  return new Response(quota.message, { status: 429, headers: { "retry-after": String(quota.retryAfter) } });
}
