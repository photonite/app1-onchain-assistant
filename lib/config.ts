import { sampling } from "./models";

// Per-call generation settings, passed straight into streamText/generateText.
// Which model each call uses is decided in lib/models.ts. `temperature` is only sent to
// models that accept it, so these take the model the call will use.
export const chatConfig = (model: string) => ({
  maxOutputTokens: 4096,
  ...sampling(model, 0.7),
});

export const extractIntentConfig = (model: string) => ({
  maxOutputTokens: 512,
  ...sampling(model, 0),
});

export const SUGGESTIONS_CONFIG = {
  maxOutputTokens: 1024, // includes reasoning tokens
};

export const TITLE_CONFIG = {
  maxOutputTokens: 512, // includes reasoning tokens
};
