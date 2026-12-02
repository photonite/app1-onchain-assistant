import type { ExecutedTx, ExecutionRecord } from "./cards";

// Every transaction sent from the card, in order (older records only stored one hash).
export function executionTransactions(e: ExecutionRecord): ExecutedTx[] {
  if (e.transactions?.length) return e.transactions;
  return e.hash ? [{ hash: e.hash, label: "Transaction", kind: "main" }] : [];
}

// The transfer/swap itself (not an approval), if it was sent.
export function mainTransaction(e: ExecutionRecord): ExecutedTx | undefined {
  return executionTransactions(e).find((t) => t.kind === "main");
}

// Plain-text form of an executed action, for the model (and extraction) to read.
export function executionNote(e: ExecutionRecord): string {
  const txs = executionTransactions(e);
  const hashes = txs.length ? txs.map((t) => `${t.label}: ${t.hash}`).join("; ") : "none sent";
  const status =
    e.status === "success"
      ? "confirmed"
      : e.status === "pending"
        ? "sent and still pending"
        : e.status === "approved"
          ? "only the approval was sent; the action itself was not sent"
          : `failed${e.reason ? ` (${e.reason})` : ""}`;
  const changes = e.changes?.length
    ? ` Balance changes: ${e.changes.map((c) => `${c.symbol} ${c.before} -> ${c.after} (${c.delta})`).join(", ")}.`
    : "";
  const fee = e.feePaid ? ` Network fee paid: ${e.feePaid.amount} ${e.feePaid.symbol}.` : "";
  return `[The user executed an action from this card in their wallet: ${e.summary}. Transactions: ${hashes}. Network: ${e.chain} (chain ID ${e.chainId}). Status: ${status}.${changes}${fee}]`;
}
