"use client";

import { Activity, CheckCircle2, FlaskConical, Info, Loader2, OctagonAlert, RotateCw, TriangleAlert, Wallet } from "lucide-react";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useConfig, useConnection } from "wagmi";
import type {
  BalanceCard,
  NameCard,
  SwapCard,
  SwitchCard,
  WrapCard,
  Card,
  ChainInfo,
  BalanceChange,
  ExecutedTx,
  ExecutionRecord,
  Fee,
  Leg,
  PriceCard,
  EstimateCard,
  RiskFlag,
  TokenInfo,
  TransferCard,
  TxCard,
} from "@/lib/cards";
import { shortHash } from "@/lib/explorer";
import { trackerStore, trackTransaction } from "@/lib/tx-tracker";
import { completeChainInfo } from "@/lib/onchain/chain-info";
import { recordExecution } from "@/lib/chat-registry";
import { executionTransactions, mainTransaction } from "@/lib/execution";
import { getOutcome } from "@/lib/transfer-outcomes";
import { fundsProblem } from "@/lib/funds";
import { executeSwap, executeWrap, sendTransfer, simulateCard, switchWalletChain, walletErrorMessage, type Progress, type Simulation } from "@/lib/wallet";
import { AddressChip, Avatar, ChainContext, CopyButton, ExplorerButton, Tip } from "./web3";
import { useWalletModal } from "./wallet-button";

const pretty = (n: string) => {
  const [int, frac] = n.split(".");
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (frac ? `.${frac}` : "");
};

const FLAG_STYLES: Record<RiskFlag["level"], { cls: string; Icon: typeof Info }> = {
  high: { cls: "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300", Icon: OctagonAlert },
  medium: { cls: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300", Icon: TriangleAlert },
  low: { cls: "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-200", Icon: TriangleAlert },
  info: { cls: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300", Icon: Info },
};

// ---------- primitives ----------

function ChainPill({ chain }: { chain: ChainInfo }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-2 py-0.5 pl-1 pr-2.5 text-xs">
      <Avatar symbol={chain.name} icon={chain.icon} size="size-4" />
      {chain.name}
    </span>
  );
}

function TokenAmount({
  token,
  amount,
  chain,
  sign,
}: {
  token: TokenInfo;
  amount?: string;
  chain: ChainInfo;
  sign?: "+" | "-";
}) {
  const color = sign === "+" ? "text-emerald-600 dark:text-emerald-400" : sign === "-" ? "text-red-600 dark:text-red-400" : "";
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Avatar symbol={token.symbol} icon={token.icon} />
      <span className={`font-semibold ${color}`}>
        {amount !== undefined && `${sign ?? ""}${pretty(amount)} `}
        {token.symbol}
      </span>
      {token.address && (
        <span className="inline-flex items-center">
          <CopyButton text={token.address} />
          <ExplorerButton chain={chain} kind="token" value={token.address} />
        </span>
      )}
    </span>
  );
}

function FeeValue({ fee }: { fee: Fee }) {
  return (
    <span>
      {fee.estimated && "~"}
      {pretty(fee.amount)} {fee.symbol}
      {fee.usd && <span className="text-muted"> ({fee.usd})</span>}
    </span>
  );
}

function Flags({ flags }: { flags: RiskFlag[] }) {
  if (!flags.length) return null;
  return (
    <div className="mt-3 space-y-2">
      <div className="flex flex-wrap gap-2">
        {flags.map((f, i) => {
          const { cls, Icon } = FLAG_STYLES[f.level];
          const pill = (
            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${cls}`}>
              <Icon className="size-3.5" />
              {f.label}
            </span>
          );
          return f.detail ? (
            <Tip key={i} label={f.detail}>
              {pill}
            </Tip>
          ) : (
            <span key={i}>{pill}</span>
          );
        })}
      </div>
      <ul className="space-y-0.5 text-xs text-muted">
        {flags
          .filter((f) => f.detail)
          .map((f, i) => (
            <li key={i}>
              <span className="font-medium text-foreground/80">{f.label}:</span> {f.detail}
            </li>
          ))}
      </ul>
    </div>
  );
}

function Shell({
  title,
  chain,
  badge,
  children,
}: {
  title: ReactNode;
  chain?: ChainInfo;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ChainContext.Provider value={chain}>
      <section className="my-2 w-full rounded-2xl border border-line bg-surface p-4 text-sm shadow-lg shadow-black/20 backdrop-blur first:mt-0">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-semibold tracking-tight">{title}</h3>
          <span className="flex items-center gap-2">
            {badge}
            {chain && <ChainPill chain={chain} />}
          </span>
        </div>
        {children}
      </section>
    </ChainContext.Provider>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-[5.5rem_1fr] items-center gap-x-3 gap-y-2.5">{children}</dl>;
}
function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

// ---------- result cards ----------

function BalanceView({ card }: { card: BalanceCard }) {
  return (
    <Shell title="Balance" chain={card.chain}>
      <Rows>
        <Row label="Address">
          <AddressChip value={card.address} />
          {card.name && <span className="ml-2 rounded-full bg-surface-3 px-2 py-0.5 text-xs">{card.name}</span>}
        </Row>
        {card.balances.map((b) => (
          <Row key={b.token.symbol + (b.token.address ?? "")} label="Holds">
            <span className="inline-flex flex-wrap items-center gap-x-2">
              <TokenAmount token={b.token} chain={card.chain} />
              <span className="text-base font-semibold tabular-nums">{pretty(b.amount)}</span>
            </span>
          </Row>
        ))}
      </Rows>
    </Shell>
  );
}

const STATUS: Record<TxCard["status"], { label: string; cls: string }> = {
  success: { label: "Success", cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  reverted: { label: "Reverted", cls: "bg-red-500/15 text-red-700 dark:text-red-300" },
  pending: { label: "Pending", cls: "bg-amber-500/15 text-amber-700 dark:text-amber-300" },
  not_found: { label: "Not found", cls: "bg-zinc-500/20 text-foreground/80" },
};

function LegsRows({ legs, chain }: { legs: Leg[]; chain: ChainInfo }) {
  const group = (direction: Leg["direction"], label: string, sign: "+" | "-") => {
    const items = legs.filter((l) => l.direction === direction);
    return items.length ? (
      <Row label={label}>
        <div className="flex flex-col gap-1.5">
          {items.map((l, i) => (
            <TokenAmount key={i} token={l.token} amount={l.amount} chain={chain} sign={sign} />
          ))}
        </div>
      </Row>
    ) : null;
  };
  return (
    <>
      {group("sent", "Sent", "-")}
      {group("received", "Received", "+")}
    </>
  );
}

function TxView({ card }: { card: TxCard }) {
  const tracked = useSyncExternalStore(
    trackerStore.subscribe,
    () => trackerStore.getSnapshot().find((t) => t.hash.toLowerCase() === card.hash.toLowerCase() && t.chain.key === card.chain.key),
    () => undefined,
  );
  // A tracked pending transaction updates live as it confirms.
  const live = card.status === "pending" && tracked && tracked.status !== "pending" ? tracked.status : card.status;
  const block = card.block ?? (live !== card.status ? tracked?.block : undefined);
  const s = STATUS[live];
  return (
    <Shell
      title="Transaction"
      chain={card.chain}
      badge={<span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>}
    >
      <Rows>
        <Row label="Hash">
          <AddressChip value={card.hash} kind="tx" />
        </Row>
        {card.from && (
          <Row label="From">
            <AddressChip value={card.from} />
          </Row>
        )}
        {card.to && (
          <Row label="To">
            <AddressChip value={card.to} />
          </Row>
        )}
        <LegsRows legs={card.legs} chain={card.chain} />
        {card.fee && (
          <Row label="Fee">
            <FeeValue fee={card.fee} />
          </Row>
        )}
        {block && <Row label="Block">{pretty(block)}</Row>}
      </Rows>
      <Flags flags={card.flags} />

      {card.status === "pending" && live === "pending" && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {tracked ? (
            <span className="inline-flex items-center gap-2 text-xs text-muted">
              <Loader2 className="size-3.5 animate-spin text-amber-500" />
              Tracking. This card updates when it confirms.
            </span>
          ) : (
            <button
              type="button"
              onClick={() => trackTransaction(card.hash, card.chain, `Transaction ${shortHash(card.hash)}`)}
              className="inline-flex h-8 items-center gap-2 rounded-full border border-line bg-surface-2 px-4 text-sm font-medium transition hover:border-accent-from/60 hover:bg-surface-3"
            >
              <Activity className="size-4" />
              Track this transaction
            </button>
          )}
        </div>
      )}
      {card.status === "pending" && live !== "pending" && (
        <p className="mt-3 text-xs text-muted">It has {live === "success" ? "confirmed" : "finished"} since this was fetched. Ask for its status again to see the full details.</p>
      )}
    </Shell>
  );
}

function PriceView({ card }: { card: PriceCard }) {
  return (
    <Shell title={`${card.symbol} / USD`} chain={card.chain}>
      {card.total && card.amount && (
        <div className="mb-2">
          <div className="text-xs text-muted">
            {pretty(card.amount)} {card.symbol} is worth
          </div>
          <div className="text-xl font-semibold tabular-nums">{card.total}</div>
        </div>
      )}
      <div className="text-xs text-muted">1 {card.symbol} =</div>
      <div className="bg-gradient-to-r from-accent-from to-accent-to bg-clip-text text-3xl font-bold tabular-nums text-transparent">
        {card.usd}
      </div>
      <div className="mt-1 text-xs text-muted">
        {card.source} · updated {new Date(card.updatedAt).toLocaleString()}
      </div>
    </Shell>
  );
}

function EstimateView({ card }: { card: EstimateCard }) {
  const impactBad = card.flags.some((f) => /price impact/i.test(f.label));
  const receive = card.mode === "receive";
  return (
    <Shell title="Estimate: Swap" chain={card.chain}>
      <Rows>
        <Row label={receive ? "You would pay" : "Pay"}>
          <TokenAmount token={card.tokenIn} amount={card.amountIn} chain={card.chain} sign="-" />
        </Row>
        <Row label={receive ? "To receive" : "You would receive"}>
          <TokenAmount token={card.tokenOut} amount={card.amountOut} chain={card.chain} sign="+" />
        </Row>
        <Row label="Rate">{card.rate}</Row>
        <Row label="Route">{card.route}</Row>
        {card.priceImpact && (
          <Row label="Price impact">
            <span className={impactBad ? "font-medium text-amber-600 dark:text-amber-300" : ""}>{card.priceImpact}</span>
          </Row>
        )}
      </Rows>
      <Flags flags={card.flags} />
      <p className="mt-3 text-xs text-muted">
        Estimate from Uniswap V3 pools, read directly from the chain. Nothing was prepared or sent, and the real amounts can differ by the time you swap. Ask me to swap it if you want to go ahead.
      </p>
    </Shell>
  );
}

type SendState =
  | { step: "idle" }
  | { step: "waiting"; label: string } // the wallet is asking the user to confirm
  | { step: "submitted"; hash: string; label: string; final: boolean } // sent, waiting to be mined (final: not just an approval)
  | { step: "success"; hash: string }
  | { step: "failed"; reason: string; hash?: string }; // with a hash: the transfer/swap was sent, so the card stays locked

// Where a card lives in the conversation, and what was already recorded for it.
export type ExecContext = { chatId: string; messageId: string; cardIndex: number; record?: ExecutionRecord };

type Result = { changes: BalanceChange[]; feePaid: { amount: string; symbol: string } };

function initialExecution(ctx?: ExecContext): { state: SendState; txs: ExecutedTx[]; result?: Result } {
  const r = ctx?.record;
  if (r) {
    const txs = executionTransactions(r);
    const main = mainTransaction(r);
    const result = r.feePaid ? { changes: r.changes ?? [], feePaid: r.feePaid } : undefined;
    if (main && r.status === "success") return { state: { step: "success", hash: main.hash }, txs, result };
    if (main && r.status === "failed") return { state: { step: "failed", hash: main.hash, reason: r.reason ?? "The transaction failed." }, txs, result };
    if (main && r.status === "pending") return { state: { step: "submitted", hash: main.hash, label: "Waiting for confirmation…", final: true }, txs, result };
    return { state: { step: "idle" }, txs, result }; // only an approval was sent: still executable
  }
  // Outcomes saved by earlier versions, keyed by message and position.
  const o = ctx ? getOutcome(`${ctx.messageId}:${ctx.cardIndex}`) : undefined;
  if (!o) return { state: { step: "idle" }, txs: [] };
  const txs: ExecutedTx[] = [{ hash: o.hash, label: "Transaction", kind: "main" }];
  if (o.status === "success") return { state: { step: "success", hash: o.hash }, txs };
  if (o.status === "failed") return { state: { step: "failed", hash: o.hash, reason: o.reason ?? "The transaction failed." }, txs };
  return { state: { step: "submitted", hash: o.hash, label: "Waiting for confirmation…", final: true }, txs };
}

// Only the parts of a record that matter for deciding whether it changed.
const recordSignature = (r: Partial<ExecutionRecord>) =>
  JSON.stringify([r.status, (r.transactions ?? (r.hash ? [{ hash: r.hash }] : [])).map((t) => t.hash), r.reason, r.changes, r.feePaid]);

// Shared by the transfer, swap and wrap cards: runs a wallet action and records its outcome.
function useExecution(
  ctx: ExecContext | undefined,
  card: { chain: ChainInfo },
  meta: { kind: ExecutionRecord["kind"]; summary: string; mainLabel: string },
  run: (progress: Progress) => Promise<void>,
) {
  const chain = card.chain;
  const [init] = useState(() => initialExecution(ctx));
  const [sent, setSent] = useState<SendState>(init.state);
  const [txs, setTxs] = useState<ExecutedTx[]>(init.txs); // every transaction sent from this card
  const [result, setResult] = useState<Result | undefined>(init.result);
  // True while this component is running the action itself (as opposed to a pending
  // transaction restored after a reload, which only the tracker can settle).
  const [live, setLive] = useState(false);

  const trackedStatus = useSyncExternalStore(
    trackerStore.subscribe,
    () => (sent.step === "submitted" ? trackerStore.getSnapshot().find((t) => t.hash.toLowerCase() === sent.hash.toLowerCase())?.status : undefined),
    () => undefined,
  );
  const state = useMemo<SendState>(() => {
    if (sent.step !== "submitted" || live) return sent;
    if (trackedStatus === "success") return { step: "success", hash: sent.hash };
    if (trackedStatus === "reverted") return { step: "failed", hash: sent.hash, reason: "The transaction was reverted on-chain." };
    return sent;
  }, [sent, trackedStatus, live]);

  // Save everything into the conversation: it keeps the card locked after a reload,
  // and puts the transaction hashes and outcome where the model can see them.
  useEffect(() => {
    if (!ctx) return;
    let status: ExecutionRecord["status"] | undefined;
    if (state.step === "success") status = "success";
    else if (state.step === "failed" && state.hash) status = "failed";
    else if (state.step === "submitted" && state.final) status = "pending";
    else if (txs.length) status = "approved"; // only an approval so far
    if (!status) return;
    const next: ExecutionRecord = {
      cardIndex: ctx.cardIndex,
      kind: meta.kind,
      status,
      transactions: txs,
      hash: txs.find((t) => t.kind === "main")?.hash,
      reason: state.step === "failed" ? state.reason : undefined,
      changes: result?.changes,
      feePaid: result?.feePaid,
      summary: meta.summary,
      chain: chain.name,
      chainId: chain.id,
    };
    if (ctx.record && recordSignature(ctx.record) === recordSignature(next)) return;
    recordExecution(ctx.chatId, ctx.messageId, next);
  }, [ctx, state, txs, result, meta.kind, meta.summary, chain.name, chain.id]);

  async function send() {
    let last: string | undefined; // the transfer/swap transaction (not an approval)
    let current: string | undefined; // hash of the step in progress (undefined until it's sent)
    setLive(true);
    setSent({ step: "waiting", label: "Check your wallet…" });
    try {
      await run({
        prompt: (label) => {
          current = undefined;
          setSent({ step: "waiting", label });
        },
        submitted: (hash, trackLabel, busyLabel, final) => {
          current = hash;
          if (final) last = hash;
          trackTransaction(hash, chain, trackLabel);
          setTxs((prev) =>
            prev.some((t) => t.hash === hash) ? prev : [...prev, { hash, label: final ? meta.mainLabel : "Approval", kind: final ? "main" : "approval" }],
          );
          setSent({ step: "submitted", hash, label: busyLabel, final });
        },
        settled: setResult,
      });
      setSent({ step: "success", hash: last! });
    } catch (e) {
      setSent({ step: "failed", hash: last, reason: walletErrorMessage(e, current !== undefined) });
    } finally {
      setLive(false);
    }
  }

  return { state, send, txs, result };
}

// Balances before/after with the signed change, then a footer line (fee).
function ChangesBox({ title, changes, footer }: { title: string; changes: BalanceChange[]; footer: string }) {
  return (
    <div className="mt-3 rounded-xl border border-line bg-surface-2 p-3 text-sm">
      <div className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">{title}</div>
      {changes.length > 0 && (
        <ul className="space-y-1.5">
          {changes.map((c) => (
            <li key={c.symbol + (c.address ?? "")} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Avatar symbol={c.symbol} icon={c.icon} size="size-4" />
              <span className="font-medium">{c.symbol}</span>
              <span className="text-muted tabular-nums">
                {pretty(c.before)} → {pretty(c.after)}
              </span>
              <span className={`font-medium tabular-nums ${c.delta.startsWith("-") ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                ({c.delta[0]}{pretty(c.delta.slice(1))})
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className={`${changes.length ? "mt-2 " : ""}text-xs text-muted`}>{footer}</div>
    </div>
  );
}

// What the transaction did: balances before/after, and the fee.
function ResultBox({ result }: { result: Result }) {
  return <ChangesBox title="Result" changes={result.changes} footer={`Network fee paid: ${result.feePaid.amount} ${result.feePaid.symbol}`} />;
}

type SimState = { step: "idle" } | { step: "running" } | { step: "done"; sim: Simulation } | { step: "error"; message: string };

// A dry run of the action against the chain's current state; nothing is sent.
function SimulationPanel({ state }: { state: SimState }) {
  if (state.step === "idle") return null;
  if (state.step === "running") {
    return (
      <p className="mt-3 flex items-center gap-2 text-xs text-muted">
        <Loader2 className="size-3.5 animate-spin" />
        Simulating against the current chain state…
      </p>
    );
  }
  if (state.step === "error") {
    return (
      <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
        <TriangleAlert className="mt-0.5 size-4 shrink-0" />
        <span className="min-w-0 break-words">{state.message}</span>
      </p>
    );
  }
  const { sim } = state;
  return (
    <div data-testid="simulation">
      <div
        role="status"
        className={`mt-3 flex items-center gap-2 text-sm font-medium ${sim.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}
      >
        {sim.ok ? <CheckCircle2 className="size-4" /> : <OctagonAlert className="size-4" />}
        {sim.ok ? "Simulation: this would succeed" : "Simulation: this would fail"}
      </div>
      {sim.steps.length > 1 && (
        <p className="mt-1 text-xs text-muted">{sim.steps.map((s) => `${s.label} ${s.ok ? "✓" : "✗"}`).join("  →  ")}</p>
      )}
      {!sim.ok && sim.reason && (
        <p className="mt-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {sim.reason} {/price moved|fresh quote/i.test(sim.reason) ? "Don't send it as is: ask me for a fresh quote." : "Don't send it as is."}
        </p>
      )}
      {sim.ok && (
        <ChangesBox
          title="Expected result"
          changes={sim.changes}
          footer={`Estimated gas ${pretty(sim.gas ?? "0")}${sim.fee ? ` · network fee ~${sim.fee.amount} ${sim.fee.symbol}` : ""}`}
        />
      )}
      <p className="mt-2 text-xs text-muted">Simulated at the current block with your balances and allowances. The real result can differ if prices move.</p>
    </div>
  );
}

// The button area under a card that executes something with the user's wallet.
function ExecFooter({
  state,
  txs,
  result,
  onSend,
  idleLabel,
  doneLabel,
  risky,
  chain,
  simulate,
  funds,
}: {
  state: SendState;
  txs: ExecutedTx[];
  result?: Result;
  simulate?: () => Promise<Simulation>;
  // The action to check the wallet's balance against (amount plus network fee).
  funds?: TransferCard | SwapCard | WrapCard;
  onSend: () => void;
  idleLabel: string;
  doneLabel: string;
  risky: boolean;
  chain: ChainInfo;
}) {
  const { isConnected, address } = useConnection();
  const { openConnect } = useWalletModal();
  const [ack, setAck] = useState(false);
  const [sim, setSim] = useState<SimState>({ step: "idle" });
  const busy = state.step === "waiting" || state.step === "submitted";
  const done = state.step === "success";

  // Check the balance up front, and again whenever the wallet, the action's state or
  // the browser tab changes, so topping up the wallet lifts the block by itself.
  const [fundsResult, setShortOnFunds] = useState<string>();
  const checking = !!funds && !!address && !done && !busy;
  const shortOnFunds = checking ? fundsResult : undefined;
  useEffect(() => {
    if (!checking || !funds || !address) return;
    let cancelled = false;
    const run = () => void fundsProblem(funds, address).then((p) => !cancelled && setShortOnFunds(p));
    run();
    window.addEventListener("focus", run);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", run);
    };
  }, [checking, funds, address, state.step]);

  async function runSimulation() {
    if (!simulate) return;
    if (!isConnected) return openConnect(); // simulating needs your address
    setSim({ step: "running" });
    try {
      setSim({ step: "done", sim: await simulate() });
    } catch (e) {
      setSim({ step: "error", message: walletErrorMessage(e) });
    }
  }
  // The transfer/swap itself was sent and failed: it can't be executed again from this card.
  const locked = state.step === "failed" && !!state.hash;

  return (
    <>
      {risky && !done && !locked && (
        <label className="mt-3 flex items-center gap-2 text-xs text-foreground/80">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="accent-accent-from" />
          I understand the risks above
        </label>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {done ? (
          <span
            role="status"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <CheckCircle2 className="size-4" />
            {doneLabel}
          </span>
        ) : locked ? null : busy ? (
          <span className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface-2 px-5 text-sm font-semibold text-muted">
            <Loader2 className="size-4 animate-spin" />
            {state.label}
          </span>
        ) : !isConnected ? (
          <button
            type="button"
            onClick={openConnect}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface-2 px-5 text-sm font-semibold transition hover:bg-surface-3"
          >
            <Wallet className="size-4" />
            Connect wallet to continue
          </button>
        ) : state.step === "failed" ? (
          <button
            type="button"
            disabled={(risky && !ack) || !!shortOnFunds}
            onClick={onSend}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-5 text-sm font-semibold text-red-700 transition hover:bg-red-500/20 disabled:opacity-40 dark:text-red-300"
          >
            <RotateCw className="size-4" />
            Retry
          </button>
        ) : (
          <button
            type="button"
            disabled={(risky && !ack) || !!shortOnFunds}
            onClick={onSend}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-r from-accent-from to-accent-to px-5 text-sm font-semibold text-black shadow-lg shadow-accent-from/20 transition hover:brightness-110 disabled:opacity-40 disabled:hover:brightness-100"
          >
            {idleLabel}
          </button>
        )}
        {simulate && !done && !locked && !busy && (
          <button
            type="button"
            onClick={runSimulation}
            disabled={sim.step === "running"}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface-2 px-4 text-sm font-medium transition hover:border-accent-from/60 hover:bg-surface-3 disabled:opacity-50"
          >
            <FlaskConical className="size-4" />
            {sim.step === "done" ? "Simulate again" : "Simulate"}
          </button>
        )}
        {state.step === "idle" && txs.length === 0 && sim.step === "idle" && <span className="text-xs text-muted">Your wallet will ask you to confirm.</span>}
      </div>

      {shortOnFunds && !done && !locked && !busy && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
          <OctagonAlert className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{shortOnFunds}</span>
        </p>
      )}

      {!done && !locked && !busy && <SimulationPanel state={sim} />}

      {state.step === "failed" && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          <OctagonAlert className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">
            {state.reason}
            {locked && " This transaction was sent, so this card can't be used again. Ask me to prepare a new one to try again."}
          </span>
        </p>
      )}

      {result && (done || locked) && <ResultBox result={result} />}

      {txs.length > 0 && (
        <ul className="mt-3 space-y-1.5 text-xs text-muted">
          {txs.map((t) => (
            <li key={t.hash} className="flex flex-wrap items-center gap-2">
              <span className="w-16 shrink-0">{t.label}</span>
              <AddressChip value={t.hash} kind="tx" chain={chain} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function TransferView({ card, ctx }: { card: TransferCard; ctx?: ExecContext }) {
  const config = useConfig();
  const { isConnected, address } = useConnection();
  const { state, send, txs, result } = useExecution(
    ctx,
    card,
    { kind: "transfer", mainLabel: "Transfer", summary: `Transfer of ${card.amount} ${card.token.symbol} to ${card.toName ? `${card.toName} (${card.to})` : card.to}` },
    (progress) => sendTransfer(config, card, progress),
  );

  return (
    <Shell title="Action: Transfer" chain={card.chain}>
      <Rows>
        <Row label="From">
          {isConnected && address ? <AddressChip value={address} /> : <span className="text-muted">Wallet not connected</span>}
        </Row>
        <Row label="To">
          <AddressChip value={card.to} />
          {card.toName && <span className="ml-2 rounded-full bg-surface-3 px-2 py-0.5 text-xs">{card.toName}</span>}
        </Row>
        <Row label="Sending">
          <TokenAmount token={card.token} amount={card.amount} chain={card.chain} sign="-" />
        </Row>
        {card.fee && (
          <Row label="Est. fee">
            <FeeValue fee={card.fee} />
          </Row>
        )}
      </Rows>
      <Flags flags={card.flags} />
      <ExecFooter
        state={state}
        txs={txs}
        result={result}
        simulate={() => simulateCard(config, card)}
        funds={card}
        onSend={send}
        idleLabel="Send with wallet"
        doneLabel="Transfer confirmed"
        risky={card.flags.some((f) => f.level === "high")}
        chain={card.chain}
      />
    </Shell>
  );
}

function SwapView({ card, ctx }: { card: SwapCard; ctx?: ExecContext }) {
  const config = useConfig();
  const { state, send, txs, result } = useExecution(
    ctx,
    card,
    { kind: "swap", mainLabel: "Swap", summary: `Swap of ${card.amountIn} ${card.tokenIn.symbol} for about ${card.amountOut} ${card.tokenOut.symbol}` },
    (progress) => executeSwap(config, card, progress),
  );
  const impactBad = card.flags.some((f) => /price impact/i.test(f.label));

  return (
    <Shell title="Action: Swap" chain={card.chain}>
      <Rows>
        <Row label="Pay">
          <TokenAmount token={card.tokenIn} amount={card.amountIn} chain={card.chain} sign="-" />
        </Row>
        <Row label="Receive">
          <TokenAmount token={card.tokenOut} amount={card.amountOut} chain={card.chain} sign="+" />
        </Row>
        <Row label="Rate">{card.rate}</Row>
        <Row label="Min. received">
          {pretty(card.minOut)} {card.tokenOut.symbol} <span className="text-muted">({card.slippage} slippage)</span>
        </Row>
        <Row label="Route">{card.route}</Row>
        {card.priceImpact && (
          <Row label="Price impact">
            <span className={impactBad ? "font-medium text-amber-600 dark:text-amber-300" : ""}>{card.priceImpact}</span>
          </Row>
        )}
        {card.fee && (
          <Row label="Est. fee">
            <FeeValue fee={card.fee} />
          </Row>
        )}
      </Rows>
      <Flags flags={card.flags} />
      <ExecFooter
        state={state}
        txs={txs}
        result={result}
        simulate={() => simulateCard(config, card)}
        funds={card}
        onSend={send}
        idleLabel={card.exec.nativeIn ? "Swap" : "Approve & swap"}
        doneLabel="Swap confirmed"
        risky={card.flags.some((f) => f.level === "high")}
        chain={card.chain}
      />
      <p className="mt-3 text-xs text-muted">Quote from Uniswap V3 pools, read directly from the chain. It can change before your transaction is mined.</p>
    </Shell>
  );
}

function WrapView({ card, ctx }: { card: WrapCard; ctx?: ExecContext }) {
  const config = useConfig();
  const wrapping = card.mode === "wrap";
  const verb = wrapping ? "Wrap" : "Unwrap";
  const { state, send, txs, result } = useExecution(
    ctx,
    card,
    {
      kind: card.mode,
      mainLabel: verb,
      summary: `${verb} of ${card.amount} ${card.tokenIn.symbol} into ${card.tokenOut.symbol}`,
    },
    (progress) => executeWrap(config, card, progress),
  );

  return (
    <Shell title={`Action: ${verb}`} chain={card.chain}>
      <Rows>
        <Row label="Pay">
          <TokenAmount token={card.tokenIn} amount={card.amount} chain={card.chain} sign="-" />
        </Row>
        <Row label="Receive">
          <TokenAmount token={card.tokenOut} amount={card.amount} chain={card.chain} sign="+" />
        </Row>
        <Row label="Rate">
          1 {card.tokenIn.symbol} = 1 {card.tokenOut.symbol} <span className="text-muted">(always 1:1, no slippage)</span>
        </Row>
        {card.fee && (
          <Row label="Est. fee">
            <FeeValue fee={card.fee} />
          </Row>
        )}
      </Rows>
      <Flags flags={card.flags} />
      <ExecFooter state={state} txs={txs} result={result} simulate={() => simulateCard(config, card)} funds={card} onSend={send} idleLabel={verb} doneLabel={`${verb} confirmed`} risky={false} chain={card.chain} />
      <p className="mt-3 text-xs text-muted">
        {wrapping
          ? `${card.tokenOut.symbol} is ${card.tokenIn.symbol} in a token form that works with DeFi apps. You can unwrap it back at any time.`
          : `This turns your ${card.tokenIn.symbol} back into ${card.tokenOut.symbol}.`}
      </p>
    </Shell>
  );
}

function NameView({ card }: { card: NameCard }) {
  const reverse = card.direction === "reverse";
  const badge =
    reverse && card.name ? (
      card.verified ? (
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">Verified</span>
      ) : (
        <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">Unverified</span>
      )
    ) : undefined;
  return (
    <Shell title={reverse ? "ENS lookup" : "ENS name"} chain={card.chain} badge={badge}>
      {card.avatar && (
        <div className="mb-3">
          <Avatar symbol={card.name ?? "?"} icon={card.avatar} size="size-14" />
        </div>
      )}
      <Rows>
        {card.name && (
          <Row label="Name">
            <span className="inline-flex items-center gap-1 font-medium">
              {card.name}
              <CopyButton text={card.name} />
            </span>
          </Row>
        )}
        {card.address && (
          <Row label="Address">
            <AddressChip value={card.address} />
          </Row>
        )}
        {card.records.map((r) => (
          <Row key={r.label} label={r.label}>
            {r.href ? (
              <a href={r.href} target="_blank" rel="noopener noreferrer" className="break-all text-accent-to underline underline-offset-2">
                {r.value}
              </a>
            ) : (
              r.value
            )}
          </Row>
        ))}
      </Rows>
      {reverse && !card.name && <p className="mt-3 text-sm text-muted">No primary ENS name is set for this address.</p>}
      {reverse && card.name && !card.verified && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-700 dark:text-amber-300">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" />
          <span>{card.name} is set as this address&apos;s name, but it doesn&apos;t point back to this address, so don&apos;t rely on it.</span>
        </p>
      )}
    </Shell>
  );
}

function SwitchView({ card }: { card: SwitchCard }) {
  const config = useConfig();
  const { isConnected, chainId } = useConnection();
  const { openConnect } = useWalletModal();
  const [state, setState] = useState<{ step: "idle" | "switching" } | { step: "failed"; reason: string }>({ step: "idle" });
  const already = isConnected && chainId === card.chain.id;

  async function run() {
    setState({ step: "switching" });
    try {
      await switchWalletChain(config, card.chain);
      setState({ step: "idle" });
    } catch (e) {
      setState({ step: "failed", reason: walletErrorMessage(e) });
    }
  }

  return (
    <Shell title="Action: Switch network" chain={card.chain}>
      <div className="flex flex-wrap items-center gap-3">
        {already ? (
          <span
            role="status"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-4 text-sm font-semibold text-emerald-700 dark:text-emerald-300"
          >
            <CheckCircle2 className="size-4" />
            Connected to {card.chain.name}
          </span>
        ) : !isConnected ? (
          <button
            type="button"
            onClick={openConnect}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-surface-2 px-5 text-sm font-semibold transition hover:bg-surface-3"
          >
            <Wallet className="size-4" />
            Connect wallet to switch
          </button>
        ) : state.step === "failed" ? (
          <button
            type="button"
            onClick={run}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-5 text-sm font-semibold text-red-700 transition hover:bg-red-500/20 dark:text-red-300"
          >
            <RotateCw className="size-4" />
            Retry
          </button>
        ) : (
          <button
            type="button"
            disabled={state.step === "switching"}
            onClick={run}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-gradient-to-r from-accent-from to-accent-to px-5 text-sm font-semibold text-black shadow-lg shadow-accent-from/20 transition hover:brightness-110 disabled:opacity-40"
          >
            {state.step === "switching" && <Loader2 className="size-4 animate-spin" />}
            {state.step === "switching" ? "Confirm in wallet…" : `Switch to ${card.chain.name}`}
          </button>
        )}
      </div>
      {state.step === "failed" && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          <OctagonAlert className="mt-0.5 size-4 shrink-0" />
          <span className="min-w-0 break-words">{state.reason}</span>
        </p>
      )}
    </Shell>
  );
}

export function CardView({ card: raw, ctx }: { card: Card; ctx?: ExecContext }) {
  // Upgrade cards saved by older versions (missing newer chain fields).
  const card = "chain" in raw && raw.chain ? ({ ...raw, chain: completeChainInfo(raw.chain) } as Card) : raw;
  switch (card.type) {
    case "balance":
      return <BalanceView card={card} />;
    case "tx":
      return <TxView card={card} />;
    case "price":
      return <PriceView card={card} />;
    case "estimate":
      return <EstimateView card={card} />;
    case "transfer":
      return <TransferView card={card} ctx={ctx} />;
    case "swap":
      return <SwapView card={card} ctx={ctx} />;
    case "wrap":
      return <WrapView card={card} ctx={ctx} />;
    case "name":
      return <NameView card={card} />;
    case "switch":
      return <SwitchView card={card} />;
  }
}
