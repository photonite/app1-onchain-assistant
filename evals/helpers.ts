import type { ExtractedIntent } from "@/lib/extract-intent";
import type { IntentCase, Matcher, Turn } from "./cases";

// Same shape the chat route sends to extractIntent: the last six messages.
export function toConversation(turns: Turn[]): string {
  return turns
    .slice(-6)
    .map((t) => `${t.role === "user" ? "User" : "Assistant"}: ${t.text}`)
    .join("\n\n");
}

export function matches(actual: unknown, expected: Matcher): boolean {
  if (typeof expected === "boolean") return actual === expected;
  if (typeof actual !== "string") return false;
  const value = actual.trim();
  if (expected instanceof RegExp) return expected.test(value);
  const accepted = Array.isArray(expected) ? expected : [expected];
  return accepted.some((a) => a.toLowerCase() === value.toLowerCase());
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || v === false;

// Returns a list of human-readable problems; empty means the extraction is as expected.
export function checkExtraction(c: IntentCase, got: ExtractedIntent): string[] {
  const { expect: want } = c;
  const problems: string[] = [];

  const intents = Array.isArray(want.intent) ? want.intent : [want.intent];
  if (!intents.includes(got.intent)) problems.push(`intent: expected ${intents.join(" | ")}, got ${got.intent}`);

  for (const [field, matcher] of Object.entries(want.fields ?? {})) {
    const actual = got[field as keyof ExtractedIntent];
    if (!matches(actual, matcher as Matcher)) problems.push(`${field}: expected ${String(matcher)}, got ${JSON.stringify(actual)}`);
  }
  for (const field of want.absent ?? []) {
    const actual = got[field];
    if (!isEmpty(actual)) problems.push(`${field}: expected empty, got ${JSON.stringify(actual)}`);
  }

  // needsClarification() semantics: only actionable intents can be blocked on a question.
  const asked = got.intent !== "other" && Boolean(got.clarification?.trim());
  if (want.clarify === true && !asked) problems.push("expected a clarifying question, got none");
  if (want.clarify === false && asked) problems.push(`expected no clarifying question, got "${got.clarification}"`);

  return problems;
}
