import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chatConfig, extractIntentConfig } from "@/lib/config";
import { DEFAULT_MODEL, modelFor, sampling, TASK_DEFAULTS } from "@/lib/models";

const VARS = ["MODEL_ID", "EXTRACT_MODEL_ID", "CHAT_MODEL_ID", "TITLE_MODEL_ID", "SUGGEST_MODEL_ID"] as const;
const KINDS = ["extract", "chat", "title", "suggest"] as const;
const saved = Object.fromEntries(VARS.map((v) => [v, process.env[v]]));
beforeEach(() => {
  for (const v of VARS) delete process.env[v];
});
afterEach(() => {
  for (const v of VARS) {
    if (saved[v] === undefined) delete process.env[v];
    else process.env[v] = saved[v];
  }
});

describe("modelFor", () => {
  it("uses each task's built-in default when nothing is set", () => {
    for (const kind of KINDS) expect(modelFor(kind)).toBe(TASK_DEFAULTS[kind]);
  });

  it("built-in defaults: Sonnet for reading and replying, Haiku for titles and suggestions (moved by comparisons)", () => {
    expect(TASK_DEFAULTS).toEqual({ extract: DEFAULT_MODEL, chat: DEFAULT_MODEL, title: "claude-haiku-5-5", suggest: "claude-haiku-5-5" });
  });

  it("MODEL_ID replaces the built-in default of every task", () => {
    process.env.MODEL_ID = "claude-opus-5-5";
    for (const kind of KINDS) expect(modelFor(kind)).toBe("claude-opus-5-5");
  });

  it("each task variable changes only its own task", () => {
    const names = { extract: "EXTRACT_MODEL_ID", chat: "CHAT_MODEL_ID", title: "TITLE_MODEL_ID", suggest: "SUGGEST_MODEL_ID" } as const;
    for (const kind of KINDS) {
      process.env[names[kind]] = "claude-haiku-5-5";
      for (const other of KINDS) expect(modelFor(other)).toBe(other === kind ? "claude-haiku-5-5" : TASK_DEFAULTS[other]);
      delete process.env[names[kind]];
    }
  });

  it("a task variable beats MODEL_ID, which still covers the other tasks", () => {
    process.env.MODEL_ID = "claude-opus-5-5";
    process.env.EXTRACT_MODEL_ID = "claude-haiku-5-5";
    expect(modelFor("extract")).toBe("claude-haiku-5-5");
    for (const kind of ["chat", "title", "suggest"] as const) expect(modelFor(kind)).toBe("claude-opus-5-5");
  });

  it("ignores blank values", () => {
    process.env.MODEL_ID = "   ";
    process.env.TITLE_MODEL_ID = "";
    for (const kind of KINDS) expect(modelFor(kind)).toBe(TASK_DEFAULTS[kind]);
  });

  it("takes no input from a request: the signature has only the call kind", () => {
    expect(modelFor.length).toBe(1);
  });
});

describe("sampling settings follow the model of each call", () => {
  it("leaves temperature out for models that reject it", () => {
    for (const model of ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-fable-5-2"]) {
      expect(sampling(model, 0.7)).toEqual({});
    }
  });

  it("sends temperature to a model that accepts it", () => {
    expect(sampling("claude-3-5-haiku-latest", 0.7)).toEqual({ temperature: 0.7 });
  });

  it("applies per call, not globally", () => {
    expect(chatConfig("claude-opus-5-5")).toEqual({ maxOutputTokens: 4096 });
    expect(chatConfig("claude-3-5-haiku-latest")).toEqual({ maxOutputTokens: 4096, temperature: 0.7 });
    expect(extractIntentConfig("claude-3-5-haiku-latest")).toEqual({ maxOutputTokens: 512, temperature: 0 });
    expect(extractIntentConfig("claude-opus-5-5")).toEqual({ maxOutputTokens: 512 });
  });
});
