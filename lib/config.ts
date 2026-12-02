export const MODEL_ID = "claude-opus-5-5";

// Newer Claude models reject sampling parameters (temperature etc.), so only
// send `temperature` to models that accept it.
const REJECTS_SAMPLING = /^claude-(fable-|mythos-|opus-(5|4-[78])|sonnet-5|haiku-5)/;

function temperature(value: number): { temperature?: number } {
  return REJECTS_SAMPLING.test(MODEL_ID) ? {} : { temperature: value };
}

// Per-call generation settings, passed straight into streamText/generateText.
// `temperature` takes effect only if MODEL_ID is switched to a model that supports it.
export const CHAT_CONFIG = {
  maxOutputTokens: 4096,
  ...temperature(0.7),
};

export const EXTRACT_INTENT_CONFIG = {
  maxOutputTokens: 512,
  ...temperature(0),
};

export const SUGGESTIONS_CONFIG = {
  maxOutputTokens: 1024, // includes reasoning tokens
};

export const TITLE_CONFIG = {
  maxOutputTokens: 512, // includes reasoning tokens
};
