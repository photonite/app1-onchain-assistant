import { entryById } from "@/lib/onchain/chains-server";
import { toChainInfo } from "@/lib/onchain/registry";

// Describe any chain by id, so the browser doesn't need viem's full chain list.
export async function GET(req: Request) {
  const id = Number(new URL(req.url).searchParams.get("id"));
  const entry = Number.isInteger(id) ? entryById(id) : undefined;
  return entry ? Response.json(toChainInfo(entry)) : Response.json({ error: "Unknown chain" }, { status: 404 });
}
