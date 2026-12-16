export const RELOAD_FLAG = "mz-reload";
export const RELOAD_ATTEMPTS = "mz-reload-attempts";

/** After this many automatic reloads still see a waiting update, offer the button. */
export const AUTO_RELOAD_LIMIT = 2;

export type UpdateDecision = "reload" | "wait" | "chip" | "none";

/**
 * Apply a downloaded update immediately when nothing is half-finished and no sync is running.
 * Otherwise wait. If automatic reloads keep failing, fall back to the Obnovit button.
 */
/** Cache name from the deployed service worker script, for example `const CACHE = "muj-zivot-v30";`. */
export function workerCacheName(script: string): string | null {
  const match = script.match(/const CACHE = "([^"]+)"/);
  return match?.[1] ?? null;
}

/**
 * The open page is older than the worker that is already live.
 * Reload once per target version. A form that is half filled waits.
 */
export function decideWorkerReload(input: {
  pageVersion: string;
  workerCache: string | null;
  alreadyTried: string | null;
  formBusy: boolean;
}): "reload" | "wait" | "none" {
  if (!input.workerCache || input.workerCache === input.pageVersion) return "none";
  if (input.alreadyTried === input.workerCache) return "none";
  if (input.formBusy) return "wait";
  return "reload";
}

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
