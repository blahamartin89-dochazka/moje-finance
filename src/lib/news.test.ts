import { describe, expect, it } from "vitest";
import { CHANGELOG } from "./version";
import { highestSeen, unseenNews, versionNumber } from "./news";

describe("unseen news", () => {
  it("hides entries from a version that was already closed", () => {
    const fresh = unseenNews(CHANGELOG, "muj-zivot-v20");
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every((item) => item.version > 20)).toBe(true);
    expect(unseenNews(CHANGELOG, "muj-zivot-v21")).toEqual([]);
  });

  it("shows only the latest batch when nothing has been closed yet", () => {
    const fresh = unseenNews(CHANGELOG, null);
    expect(fresh.every((item) => item.version === versionNumber("muj-zivot-v21"))).toBe(true);
    expect(fresh.length).toBeLessThan(CHANGELOG.length);
  });

  it("keeps the further version from the phone and the account", () => {
    expect(highestSeen("muj-zivot-v18", "muj-zivot-v20")).toBe("muj-zivot-v20");
    expect(highestSeen(null, "muj-zivot-v19")).toBe("muj-zivot-v19");
    expect(highestSeen(null, "")).toBeNull();
  });
});
