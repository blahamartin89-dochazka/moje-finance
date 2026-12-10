export const RELOAD_FLAG = "mz-reload";
export const RELOAD_ATTEMPTS = "mz-reload-attempts";

/** After this many automatic reloads still see a waiting update, offer the button. */
export const AUTO_RELOAD_LIMIT = 2;

export type UpdateDecision = "reload" | "wait" | "chip" | "none";

/**
 * Apply a downloaded update immediately when nothing is half-finished and no sync is running.
 * Otherwise wait. If automatic reloads keep failing, fall back to the Obnovit button.
 */
export function decideUpdate(input: {
  updateReady: boolean;
  busy: boolean;
  syncing: boolean;
  failedReloads: number;
}): UpdateDecision {
  if (!input.updateReady) return "none";
  if (input.failedReloads >= AUTO_RELOAD_LIMIT) return "chip";
  if (input.busy || input.syncing) return "wait";
  return "reload";
}
