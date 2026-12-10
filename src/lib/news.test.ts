import { describe, expect, it } from "vitest";
import { CHANGELOG } from "./version";
import { highestSeen, unseenNews } from "./news";

describe("unseen news", () => {
  it("hides entries from a version that was already closed", () => {
    const fresh = unseenNews(CHANGELOG, "muj-zivot-v23");
    expect(fresh.length).toBeGreaterThan(0);
    expect(fresh.every((item) => item.version > 23)).toBe(true);
    expect(unseenNews(CHANGELOG, "muj-zivot-v24")).toEqual([]);
  });

  it("shows only the latest batch when nothing has been closed yet", () => {
    const fresh = unseenNews(CHANGELOG, null);
    const latest = Math.max(...CHANGELOG.map((item) => item.version));
    expect(fresh.every((item) => item.version === latest)).toBe(true);
    expect(fresh.length).toBeLessThan(CHANGELOG.length);
  });

  it("keeps the further version from the phone and the account", () => {
    expect(highestSeen("muj-zivot-v18", "muj-zivot-v20")).toBe("muj-zivot-v20");
    expect(highestSeen(null, "muj-zivot-v19")).toBe("muj-zivot-v19");
    expect(highestSeen(null, "")).toBeNull();
  });
});
