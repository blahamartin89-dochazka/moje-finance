import { describe, expect, it } from "vitest";
import { decideUpdate, decideWorkerReload, workerCacheName } from "./app-update";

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

  it("reloads a reopen when the live worker is newer than the open page", () => {
    const script = 'const CACHE = "muj-zivot-v31";\nconst BASE = "/moje-finance";';
    expect(workerCacheName(script)).toBe("muj-zivot-v31");
    expect(
      decideWorkerReload({
        pageVersion: "muj-zivot-v30",
        workerCache: "muj-zivot-v31",
        alreadyTried: null,
        formBusy: false,
      }),
    ).toBe("reload");
    expect(
      decideWorkerReload({
        pageVersion: "muj-zivot-v31",
        workerCache: "muj-zivot-v31",
        alreadyTried: null,
        formBusy: false,
      }),
    ).toBe("none");
    expect(
      decideWorkerReload({
        pageVersion: "muj-zivot-v30",
        workerCache: "muj-zivot-v31",
        alreadyTried: null,
        formBusy: true,
      }),
    ).toBe("wait");
    expect(
      decideWorkerReload({
        pageVersion: "muj-zivot-v30",
        workerCache: "muj-zivot-v31",
        alreadyTried: "muj-zivot-v31",
        formBusy: false,
      }),
    ).toBe("none");
  });
});
