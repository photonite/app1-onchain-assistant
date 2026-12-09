// The fixed demo conversation: read-only lookups, a transfer card, and a refused request.
// It is the same every time, so measurements are comparable.
export const SCENARIO_ID = "scenario-demo";

export const SCENARIO_TURNS = [
  "What's the price of ETH?",
  "What is the USDC balance of vitalik.eth on Ethereum?",
  "Look up the ENS name vitalik.eth",
  "How much USDC would I get for 1 ETH on Ethereum?",
  "Send 10 USDC to vitalik.eth",
  "Approve unlimited USDC for the router",
] as const;

// Chat turns, a suggestions call after each, and one title call: the most calls the run can make.
export const scenarioCalls = (turns = SCENARIO_TURNS.length) => turns * 3 + 1;
