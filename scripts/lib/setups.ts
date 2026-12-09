import { TASK_ENV } from "../../lib/models";

// A model setup assigns models to tasks for one run of the demo conversation, so the whole
// conversation's cost and speed can be compared per setup.
export type Setup = { name: string; description: string; env: Record<string, string> };

export const SETUPS: Setup[] = [
  { name: "all-opus", description: "Opus 5.5 for every task", env: { MODEL_ID: "claude-opus-5-5" } },
  { name: "all-sonnet", description: "Sonnet 5.5 for every task", env: { MODEL_ID: "claude-sonnet-5-5" } },
  { name: "defaults", description: "The app's built-in per-task defaults", env: {} },
];

export const setupNamed = (name: string) => SETUPS.find((s) => s.name === name);

const MODEL_VARS = ["MODEL_ID", ...Object.values(TASK_ENV)];

// Make the environment say exactly what the setup says: any model variable already set (for
// example in .env.local) is cleared first, so it cannot leak into the measurement.
export function applySetup(env: Record<string, string | undefined>, setup: Setup): void {
  for (const name of MODEL_VARS) delete env[name];
  Object.assign(env, setup.env);
}

export const setupLogPath = (name: string) => `reports/setups/${name}.jsonl`;
