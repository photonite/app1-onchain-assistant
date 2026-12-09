import { afterEach, describe, expect, it, vi } from "vitest";

// `connection()` only works inside a Next request; the route logic is what is tested here.
vi.mock("next/server", () => ({ connection: async () => {} }));
import { describeModels, modelLabel, modelsInUse } from "../lib/models";
import { GET } from "../app/api/models/route";

afterEach(() => {
  delete process.env.MODEL_ID;
  delete process.env.EXTRACT_MODEL_ID;
});

describe("modelLabel", () => {
  it("makes readable names for known families", () => {
    expect(modelLabel("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(modelLabel("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
    expect(modelLabel("claude-haiku-5-5")).toBe("Claude Haiku 5.5");
    expect(modelLabel("claude-fable-5")).toBe("Claude Fable 5");
  });

  it("falls back to the ID itself", () => {
    expect(modelLabel("claude-opus-4-1-20250805")).toBe("claude-opus-4-1-20250805");
    expect(modelLabel("my-custom-model")).toBe("my-custom-model");
  });
});

describe("modelsInUse", () => {
  it("shows the default for every job when nothing is set", () => {
    const s = "Claude Sonnet 5.5";
    expect(modelsInUse()).toEqual({ extract: s, chat: s, title: "Claude Haiku 5.5", suggest: "Claude Haiku 5.5" });
    expect(describeModels(modelsInUse())).toBe("Claude Sonnet 5.5 (reads, replies) · Claude Haiku 5.5 (titles, suggestions)");
  });

  it("groups jobs by model when they differ", () => {
    process.env.MODEL_ID = "claude-sonnet-5-5";
    process.env.EXTRACT_MODEL_ID = "claude-haiku-5-5";
    expect(describeModels(modelsInUse())).toBe("Claude Haiku 5.5 (reads) · Claude Sonnet 5.5 (replies, titles, suggestions)");
  });

  it("describes older saved messages that only know two jobs", () => {
    expect(describeModels({ chat: "Claude Opus 5.5", extract: "Claude Opus 5.5" })).toBe("Claude Opus 5.5 (reads, replies)");
  });
});

describe("GET /api/models", () => {
  it("returns the models in use and nothing else", async () => {
    process.env.MODEL_ID = "claude-haiku-5-5";
    expect(await (await GET()).json()).toEqual({ extract: "Claude Haiku 5.5", chat: "Claude Haiku 5.5", title: "Claude Haiku 5.5", suggest: "Claude Haiku 5.5" });
  });
});
