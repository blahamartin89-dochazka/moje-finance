import { describe, expect, it } from "vitest";
import { decideUpdate } from "./app-update";

describe("app update", () => {
  it("reloads only on a cold start before the first tap", () => {
    expect(
      decideUpdate({ updateReady: true, userHasInteracted: false, alreadyReloaded: false, resumedFromCache: false }),
    ).toBe("reload");
  });

  it("never reloads while the app is in use, after a reload, or when restored", () => {
    expect(
      decideUpdate({ updateReady: true, userHasInteracted: true, alreadyReloaded: false, resumedFromCache: false }),
    ).toBe("chip");
    expect(
      decideUpdate({ updateReady: true, userHasInteracted: false, alreadyReloaded: true, resumedFromCache: false }),
    ).toBe("chip");
    expect(
      decideUpdate({ updateReady: true, userHasInteracted: false, alreadyReloaded: false, resumedFromCache: true }),
    ).toBe("chip");
  });

  it("does nothing when there is no update", () => {
    expect(
      decideUpdate({ updateReady: false, userHasInteracted: false, alreadyReloaded: false, resumedFromCache: false }),
    ).toBe("none");
  });
});
