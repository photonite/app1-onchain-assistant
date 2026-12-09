import { generateTitle } from "@/lib/title";
import { safeId } from "@/lib/usage-log";
import { callerFrom, checkQuota, recordUsage } from "@/lib/usage";

export const maxDuration = 30;

// Titles are a nicety: any failure just means the placeholder title stays.
export async function POST(req: Request) {
  let text: unknown;
  let conversationId: unknown;
  let messageId: unknown;
  try {
    ({ text, conversationId, messageId } = await req.json());
  } catch {
    return Response.json({ title: null }, { status: 400 });
  }
  if (typeof text !== "string" || !text.trim()) return Response.json({ title: null }, { status: 400 });
  // Over the free allowance: skip the model call (the placeholder title stays).
  const caller = callerFrom(req);
  if (!(await checkQuota(caller)).ok) return Response.json({ title: null });
  try {
    return Response.json({ title: await generateTitle(text, (tokens) => void recordUsage(caller, { tokens }), { conversationId: safeId(conversationId), turnId: safeId(messageId) }) });
  } catch (error) {
    console.error("Title generation failed:", error);
    return Response.json({ title: null });
  }
}
