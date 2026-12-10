export const RELOAD_FLAG = "mz-reload";

export type UpdateDecision = "reload" | "chip" | "none";

/**
 * A new build may reload only at a cold start, before the first tap.
 * After that, or when the page was restored from the background, just offer a chip.
 */
export function decideUpdate(input: {
  updateReady: boolean;
  userHasInteracted: boolean;
  alreadyReloaded: boolean;
  resumedFromCache: boolean;
}): UpdateDecision {
  if (!input.updateReady) return "none";
  if (input.alreadyReloaded || input.userHasInteracted || input.resumedFromCache) return "chip";
  return "reload";
}
