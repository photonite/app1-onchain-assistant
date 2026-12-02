"use client";

import * as Tooltip from "@radix-ui/react-tooltip";
import { Check, Copy, ExternalLink } from "lucide-react";
import { createContext, useContext, useState, type ReactNode } from "react";
import { explorerLink, shortHash, type ExplorerKind, type ExplorerRef } from "@/lib/explorer";

// The chain a message is about; lets any address inside it get an explorer link.
export const ChainContext = createContext<ExplorerRef | undefined>(undefined);

export function Tip({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Tooltip.Root delayDuration={120}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          sideOffset={6}
          className="z-50 max-w-xs break-all rounded-md border border-line bg-popover px-2 py-1 text-xs text-foreground shadow-xl"
        >
          {label}
          <Tooltip.Arrow className="fill-popover" />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

export function Avatar({ symbol, icon, size = "size-5" }: { symbol: string; icon?: string; size?: string }) {
  const [failed, setFailed] = useState(false);
  if (icon && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- remote icon with letter fallback
      <img src={icon} alt="" className={`${size} shrink-0 rounded-full bg-surface-3`} onError={() => setFailed(true)} />
    );
  }
  const hue = [...symbol].reduce((h, ch) => h + ch.charCodeAt(0) * 37, 0) % 360;
  return (
    <span
      className={`${size} flex shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white`}
      style={{ backgroundColor: `hsl(${hue} 55% 45%)` }}
    >
      {symbol.slice(0, 1)}
    </span>
  );
}

const iconBtn =
  "inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted transition hover:bg-surface-3 hover:text-white focus-visible:outline-2 focus-visible:outline-accent-from";

export function ActionButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tip label={label}>
      <button type="button" aria-label={label} onClick={onClick} className={iconBtn}>
        {children}
      </button>
    </Tip>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Tip label={copied ? "Copied!" : "Copy"}>
      <button
        type="button"
        aria-label="Copy"
        className={iconBtn}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            // clipboard unavailable
          }
        }}
      >
        {copied ? <Check className="size-3.5 text-emerald-400" /> : <Copy className="size-3.5" />}
      </button>
    </Tip>
  );
}

export function ExplorerButton({ chain, kind, value }: { chain: ExplorerRef; kind: ExplorerKind; value: string }) {
  return (
    <Tip label={`View on ${chain.explorerName}`}>
      <a
        href={explorerLink(chain, kind, value)}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`View on ${chain.explorerName}`}
        className={iconBtn}
      >
        <ExternalLink className="size-3.5" />
      </a>
    </Tip>
  );
}

// Shortened address / hash / token contract with copy and (when the chain is known) explorer buttons.
export function AddressChip({
  value,
  kind = "address",
  chain,
  label,
}: {
  value: string;
  kind?: ExplorerKind;
  chain?: ExplorerRef;
  label?: ReactNode;
}) {
  const ctx = useContext(ChainContext);
  const key = chain ?? ctx;
  return (
    <span className="inline-flex items-center gap-0.5 rounded-lg bg-surface-2 py-0.5 pl-2 pr-0.5 align-middle">
      {label}
      <Tip label={value}>
        <code className="font-mono text-xs">{shortHash(value)}</code>
      </Tip>
      <CopyButton text={value} />
      {key?.explorer && <ExplorerButton chain={key} kind={kind} value={value} />}
    </span>
  );
}
