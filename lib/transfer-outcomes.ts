// Remembers what happened to each transfer card (keyed by message + position),
// so a card doesn't turn back into a live "Send" button after a reload.
export type Outcome = { hash: string; status: "pending" | "success" | "failed"; reason?: string };

const KEY = "onchain-transfers:v1";

function readAll(): Record<string, Outcome> {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
}

export const getOutcome = (key: string): Outcome | undefined => readAll()[key];

export function saveOutcome(key: string, outcome: Outcome) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readAll(), [key]: outcome }));
  } catch {
    // not persisted
  }
}
