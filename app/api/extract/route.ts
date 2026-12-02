import { extractIntent } from "@/lib/extract-intent";
import { friendlyErrorMessage } from "@/lib/errors";
import { callerFrom, checkQuota, quotaResponse, recordUsage } from "@/lib/usage";

export async function POST(req: Request) {
  const { question } = await req.json();
  if (typeof question !== "string" || !question.trim()) {
    return Response.json({ error: "`question` (string) is required" }, { status: 400 });
  }
  const caller = callerFrom(req);
  const quota = await checkQuota(caller);
  if (!quota.ok) return quotaResponse(quota);
  await recordUsage(caller, { requests: 1 });
  try {
    return Response.json(await extractIntent(question, undefined, (tokens) => void recordUsage(caller, { tokens })));
  } catch (error) {
    return Response.json({ error: friendlyErrorMessage(error) }, { status: 502 });
  }
}
