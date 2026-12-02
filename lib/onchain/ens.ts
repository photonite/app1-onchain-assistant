import { getAddress, isAddressEqual, type Address } from "viem";
import { normalize } from "viem/ens";
import type { NameCard } from "../cards";
import { CHAINS, toChainInfo } from "./registry";
import { client, UserInputError } from "./shared";

// ENS (Ethereum Name Service) lives on Ethereum mainnet. Off-chain names such as
// jesse.base.eth are resolved through ENS's CCIP-read gateways by viem.
const ens = () => client(CHAINS.ethereum);

// Anything shaped like a domain name: "vitalik.eth", "jesse.base.eth", "example.com".
export const looksLikeName = (value: string) => !/^0x/i.test(value.trim()) && /^[^\s/@]+\.[^\s/@.]{2,}$/.test(value.trim());

function timeout<T>(promise: Promise<T>, ms = 10_000): Promise<T> {
  return Promise.race([promise, new Promise<never>((_, reject) => setTimeout(() => reject(new Error("ENS lookup timed out")), ms))]);
}

export function normalizeName(raw: string): string {
  try {
    return normalize(raw.trim());
  } catch {
    throw new UserInputError(`"${raw}" isn't a valid ENS name.`);
  }
}

export async function resolveName(raw: string): Promise<{ name: string; address: Address }> {
  const name = normalizeName(raw);
  let address;
  try {
    address = await timeout(ens().getEnsAddress({ name }));
  } catch {
    throw new UserInputError(`I couldn't reach ENS to look up "${raw}". Please try again in a moment.`);
  }
  if (!address) {
    throw new UserInputError(`I couldn't find an address for "${raw}". It may not be registered, or it has no address set.`);
  }
  return { name, address: getAddress(address) };
}

// Public profile records worth showing, in display order.
const RECORDS: { key: string; label: string; href?: (v: string) => string | undefined }[] = [
  { key: "description", label: "About" },
  {
    key: "url",
    label: "Website",
    // Records are untrusted text: only link real web addresses (never javascript: and friends).
    href: (v) => (/^https?:\/\/\S+$/i.test(v) ? v : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) ? `https://${v}` : undefined),
  },
  { key: "com.twitter", label: "X / Twitter", href: (v) => `https://x.com/${encodeURIComponent(v.replace(/^@/, ""))}` },
  { key: "com.github", label: "GitHub", href: (v) => `https://github.com/${encodeURIComponent(v)}` },
];

async function profile(name: string): Promise<Pick<NameCard, "avatar" | "records">> {
  const c = ens();
  const [avatar, ...texts] = await Promise.all([
    timeout(c.getEnsAvatar({ name })).catch(() => null),
    ...RECORDS.map((r) => timeout(c.getEnsText({ name, key: r.key })).catch(() => null)),
  ]);
  const records = RECORDS.flatMap((r, i) => {
    const value = texts[i]?.trim();
    return value ? [{ label: r.label, value: value.slice(0, 300), href: r.href?.(value) }] : [];
  });
  return { avatar: avatar ?? undefined, records };
}

const chainInfo = () => toChainInfo(CHAINS.ethereum);

export async function lookupName(raw: string): Promise<NameCard> {
  const { name, address } = await resolveName(raw);
  return { type: "name", chain: chainInfo(), direction: "forward", name, address, ...(await profile(name)) };
}

export async function lookupAddress(address: Address): Promise<NameCard> {
  let name: string | null = null;
  try {
    name = await timeout(ens().getEnsName({ address }));
  } catch {
    throw new UserInputError("I couldn't reach ENS to look that address up. Please try again in a moment.");
  }
  if (!name) return { type: "name", chain: chainInfo(), direction: "reverse", address, records: [] };

  // A reverse record is only trustworthy if the name points back at the address.
  const forward = await timeout(ens().getEnsAddress({ name: normalize(name) })).catch(() => null);
  const verified = !!forward && isAddressEqual(forward, address);
  return {
    type: "name",
    chain: chainInfo(),
    direction: "reverse",
    name,
    address,
    verified,
    ...(verified ? await profile(name) : { records: [] }),
  };
}
