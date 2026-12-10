import { describe, expect, it } from "vitest";
import { decideUpdate } from "./app-update";

describe("app update", () => {
  it("reloads as soon as an update is ready and the screen is idle", () => {
    expect(decideUpdate({ updateReady: true, busy: false, syncing: false, failedReloads: 0 })).toBe("reload");
  });

  it("waits while a form is open or a sync is running", () => {
    expect(decideUpdate({ updateReady: true, busy: true, syncing: false, failedReloads: 0 })).toBe("wait");
    expect(decideUpdate({ updateReady: true, busy: false, syncing: true, failedReloads: 0 })).toBe("wait");
  });

  it("offers the button only after automatic reloads keep failing", () => {
    expect(decideUpdate({ updateReady: true, busy: false, syncing: false, failedReloads: 2 })).toBe("chip");
    expect(decideUpdate({ updateReady: true, busy: true, syncing: false, failedReloads: 2 })).toBe("chip");
  });

  it("does nothing when there is no update", () => {
    expect(decideUpdate({ updateReady: false, busy: false, syncing: false, failedReloads: 0 })).toBe("none");
  });
});
