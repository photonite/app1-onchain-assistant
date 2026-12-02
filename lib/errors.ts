import { APICallError } from "ai";

export function friendlyErrorMessage(error: unknown): string {
  if (APICallError.isInstance(error)) {
    const status = error.statusCode;
    if (status === 401 || status === 403) {
      // Config problem, not something the user can fix: log it for the operator.
      console.error("Claude API key rejected (check ANTHROPIC_API_KEY):", error.message);
      return "The assistant is unavailable right now. Please try again later.";
    }
    if (status === 429) {
      return "Claude is rate limiting requests right now. Please wait a moment and try again.";
    }
    if (status === 529 || (status !== undefined && status >= 500)) {
      return "Claude is temporarily unavailable. Please try again shortly.";
    }
  }
  console.error(error);
  return "Something went wrong while contacting Claude. Please try again.";
}
