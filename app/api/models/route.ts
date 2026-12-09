import { connection } from "next/server";
import { modelsInUse } from "@/lib/models";

// Which models the assistant uses, for the header badge. Read-only: the model is set by
// the server's environment, never by the request.
export async function GET() {
  await connection(); // read the environment per request, not once at build time
  return Response.json(modelsInUse());
}
