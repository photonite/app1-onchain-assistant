import { generateTitle } from "@/lib/title";

export const maxDuration = 30;

// Titles are a nicety: any failure just means the placeholder title stays.
export async function POST(req: Request) {
  let text: unknown;
  try {
    ({ text } = await req.json());
  } catch {
    return Response.json({ title: null }, { status: 400 });
  }
  if (typeof text !== "string" || !text.trim()) return Response.json({ title: null }, { status: 400 });
  try {
    return Response.json({ title: await generateTitle(text) });
  } catch (error) {
    console.error("Title generation failed:", error);
    return Response.json({ title: null });
  }
}
