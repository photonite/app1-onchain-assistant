import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { chatConfig, extractIntentConfig } from "@/lib/config";
import { DEFAULT_MODEL, modelFor, sampling } from "@/lib/models";

const saved = { main: process.env.MODEL_ID, extract: process.env.EXTRACT_MODEL_ID };
beforeEach(() => {
  delete process.env.MODEL_ID;
  delete process.env.EXTRACT_MODEL_ID;
});
afterEach(() => {
  if (saved.main === undefined) delete process.env.MODEL_ID;
  else process.env.MODEL_ID = saved.main;
  if (saved.extract === undefined) delete process.env.EXTRACT_MODEL_ID;
  else process.env.EXTRACT_MODEL_ID = saved.extract;
});

describe("modelFor", () => {
  it("uses the default model for every kind when nothing is set", () => {
    for (const kind of ["extract", "chat", "title", "suggest"] as const) expect(modelFor(kind)).toBe(DEFAULT_MODEL);
  });

  it("MODEL_ID changes every kind", () => {
    process.env.MODEL_ID = "claude-sonnet-5-5";
    for (const kind of ["extract", "chat", "title", "suggest"] as const) expect(modelFor(kind)).toBe("claude-sonnet-5-5");
  });

  it("EXTRACT_MODEL_ID changes extraction only", () => {
    process.env.EXTRACT_MODEL_ID = "claude-haiku-5-5";
    expect(modelFor("extract")).toBe("claude-haiku-5-5");
    expect(modelFor("chat")).toBe(DEFAULT_MODEL);
    expect(modelFor("title")).toBe(DEFAULT_MODEL);
    expect(modelFor("suggest")).toBe(DEFAULT_MODEL);
  });

  it("extraction follows MODEL_ID unless it has its own", () => {
    process.env.MODEL_ID = "claude-sonnet-5-5";
    expect(modelFor("extract")).toBe("claude-sonnet-5-5");
    process.env.EXTRACT_MODEL_ID = "claude-haiku-5-5";
    expect(modelFor("extract")).toBe("claude-haiku-5-5");
    expect(modelFor("chat")).toBe("claude-sonnet-5-5");
  });

  it("ignores blank values", () => {
    process.env.MODEL_ID = "   ";
    process.env.EXTRACT_MODEL_ID = "";
    expect(modelFor("extract")).toBe(DEFAULT_MODEL);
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
