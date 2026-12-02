import { suggestFollowUps } from "@/lib/suggest";
import type { ChatMessage } from "@/lib/types";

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
  try {
    return Response.json({ suggestions: await suggestFollowUps(messages) });
  } catch (error) {
    console.error("Follow-up suggestions failed:", error);
    return Response.json({ suggestions: [] });
  }
}
