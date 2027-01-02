// Kept apart from ai.ts so the Settings page (a client component) can list the models without the AI SDK.

/** Models the owner can pick for Messenger replies (Settings → Messenger), cheapest first. */
export const MESSENGER_AI_MODELS = [
  { id: "claude-haiku-5-5", label: "Haiku 5.5 (cheapest, about ₱0.01 per reply)" },
  { id: "claude-sonnet-5-5", label: "Sonnet 5.5 (about ₱0.10 per reply)" },
  { id: "claude-opus-5-5", label: "Opus 5.5 (best, about ₱0.20 per reply)" },
] as const;
export const DEFAULT_MESSENGER_MODEL = "claude-opus-5-5";

/** The model saved in Settings → Messenger; the default when it is missing or unknown. */
export function messengerModel(saved: string | null | undefined): string {
  return MESSENGER_AI_MODELS.some((m) => m.id === saved) ? saved! : DEFAULT_MESSENGER_MODEL;
}
