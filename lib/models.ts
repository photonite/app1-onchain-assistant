// Which model each kind of call uses. Read from the server environment only: nothing in a
// request can choose a model (a visitor could otherwise pick the most expensive one).
//
//   MODEL_ID          the model for every call (default below)
//   EXTRACT_MODEL_ID  optional: a different model for intent extraction only
export type CallKind = "extract" | "chat" | "title" | "suggest";

export const DEFAULT_MODEL = "claude-sonnet-5-5";

const clean = (value: string | undefined) => value?.trim() || undefined;

export function modelFor(kind: CallKind): string {
  const main = clean(process.env.MODEL_ID) ?? DEFAULT_MODEL;
  return kind === "extract" ? (clean(process.env.EXTRACT_MODEL_ID) ?? main) : main;
}

// Newer Claude models reject sampling parameters (temperature etc.).
const REJECTS_SAMPLING = /^claude-(fable-|mythos-|opus-(5|4-[78])|sonnet-5|haiku-5)/;

// Only send `temperature` to a model that accepts it. Decided per model, because
// different calls can now use different models.
export function sampling(model: string, temperature: number): { temperature?: number } {
  return REJECTS_SAMPLING.test(model) ? {} : { temperature };
}

// A readable name for the interface: "claude-opus-5-5" -> "Claude Opus 5.5". Anything that
// does not follow that pattern (a dated or custom ID) is shown as is.
export function modelLabel(id: string): string {
  const m = /^claude-(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d+))?$/.exec(id);
  if (!m) return id;
  const family = m[1][0].toUpperCase() + m[1].slice(1);
  return `Claude ${family} ${m[2]}${m[3] ? `.${m[3]}` : ""}`;
}

// What the interface shows: every model in use, by job. An unset variable resolves to the
// default model, so nothing is ever blank. (Messages saved earlier may lack some jobs.)
export type ModelsInUse = Partial<Record<CallKind, string>>;

export function modelsInUse(): ModelsInUse {
  return {
    extract: modelLabel(modelFor("extract")),
    chat: modelLabel(modelFor("chat")),
    title: modelLabel(modelFor("title")),
    suggest: modelLabel(modelFor("suggest")),
  };
}

const JOBS: [CallKind, string][] = [["extract", "reads"], ["chat", "replies"], ["title", "titles"], ["suggest", "suggestions"]];

// Models that share a name are listed once with all their jobs:
// "Claude Opus 5.5 (reads, replies, titles, suggestions)".
export function describeModels(m: ModelsInUse): string {
  const groups = new Map<string, string[]>();
  for (const [kind, job] of JOBS) {
    const name = m[kind];
    if (name) groups.set(name, [...(groups.get(name) ?? []), job]);
  }
  return [...groups].map(([name, jobs]) => `${name} (${jobs.join(", ")})`).join(" · ");
}
