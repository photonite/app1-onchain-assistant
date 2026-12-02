import { extractIntent } from "@/lib/extract-intent";
import { friendlyErrorMessage } from "@/lib/errors";

export async function POST(req: Request) {
  const { question } = await req.json();
  if (typeof question !== "string" || !question.trim()) {
    return Response.json({ error: "`question` (string) is required" }, { status: 400 });
  }
  try {
    return Response.json(await extractIntent(question));
  } catch (error) {
    return Response.json({ error: friendlyErrorMessage(error) }, { status: 502 });
  }
}
