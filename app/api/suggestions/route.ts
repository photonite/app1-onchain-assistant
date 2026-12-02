import { suggestFollowUps } from "@/lib/suggest";
import type { ChatMessage } from "@/lib/types";
import { callerFrom, checkQuota, recordUsage } from "@/lib/usage";

export const maxDuration = 30;

// Suggestions are a nicety: any failure just means "no suggestions".
export async function POST(req: Request) {
  let messages: ChatMessage[];
  try {
    ({ messages } = await req.json());
    if (!Array.isArray(messages) || !messages.length) throw new Error("bad input");
  } catch {
    return Response.json({ suggestions: [] }, { status: 400 });
  }
  const caller = callerFrom(req);
  if (!(await checkQuota(caller)).ok) return Response.json({ suggestions: [] });
  try {
    return Response.json({ suggestions: await suggestFollowUps(messages, (tokens) => void recordUsage(caller, { tokens })) });
  } catch (error) {
    console.error("Follow-up suggestions failed:", error);
    return Response.json({ suggestions: [] });
  }
}
