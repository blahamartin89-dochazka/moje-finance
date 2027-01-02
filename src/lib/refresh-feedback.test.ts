import { describe, expect, it } from "vitest";
import {
  countNewPayments,
  formatClock,
  investmentsRefreshNote,
  newPaymentsLabel,
  overviewRefreshNote,
  paymentsRefreshNote,
  statusFromQueryError,
} from "./refresh-feedback";

describe("refresh feedback", () => {
  it("counts only payments that were not on the phone yet", () => {
    expect(countNewPayments(["a", "b"], [{ id: "a" }, { id: "b" }, { id: "c" }])).toBe(1);
    expect(countNewPayments(new Set(["a"]), [{ id: "a" }])).toBe(0);
  });

  it("uses Czech plural forms for new payments", () => {
    expect(newPaymentsLabel(0)).toBe("žádné nové platby");
    expect(newPaymentsLabel(1)).toBe("1 nová platba");
    expect(newPaymentsLabel(3)).toBe("3 nové platby");
    expect(newPaymentsLabel(5)).toBe("5 nových plateb");
  });

  it("confirms a finished payments refresh in Czech", () => {
    const at = new Date("2026-12-24T14:24:00Z");
    expect(formatClock(at)).toBe("15:24");
    expect(paymentsRefreshNote({ status: "ok", added: 0 }, at)).toEqual({
      tone: "ok",
      text: "Aktualizováno 15:24 · žádné nové platby",
    });
    expect(paymentsRefreshNote({ status: "ok", added: 2 }, at).text).toBe("Aktualizováno 15:24 · 2 nové platby");
    expect(paymentsRefreshNote({ status: "skipped", added: 0 }, at).text).toBe(
      "Aktualizováno 15:24 · platby jsou jen v telefonu",
    );
  });

  it("shows a Czech error when payments cannot be loaded", () => {
    const at = new Date("2026-12-24T14:24:00Z");
    expect(paymentsRefreshNote({ status: "offline", added: 0 }, at)).toEqual({
      tone: "error",
      text: "Platby se nepodařilo načíst. Zkontroluj připojení.",
    });
    expect(paymentsRefreshNote({ status: "denied", added: 0 }, at).text).toBe(
      "Nejsi přihlášený. Platby zůstaly v telefonu.",
    );
  });

  it("covers overview and investments refresh notes", () => {
    const at = new Date("2026-12-24T14:24:00Z");
    expect(overviewRefreshNote("ok", at).text).toBe("Aktualizováno 15:24");
    expect(overviewRefreshNote("offline", at).tone).toBe("error");
    expect(investmentsRefreshNote(true, at).text).toBe("Aktualizováno 15:24");
    expect(investmentsRefreshNote(false, at).text).toBe("Investice se nepodařilo načíst. Zkontroluj připojení.");
    expect(investmentsRefreshNote("denied", at).text).toBe("Nejsi přihlášený. Investice zůstaly v telefonu.");
    expect(investmentsRefreshNote("skipped", at).text).toBe("Aktualizováno 15:24 · investice jsou jen v telefonu");
  });

  it("treats a missing login as denied, not as a dropped connection", () => {
    expect(statusFromQueryError({ status: 401, message: "JWT expired" })).toBe("denied");
    expect(statusFromQueryError({ message: "Failed to fetch" })).toBe("offline");
  });

  it("shows Revolut sync counts and errors in Czech", () => {
    const at = new Date("2026-12-24T14:24:00Z");
    expect(paymentsRefreshNote({ status: "ok", added: 3, revolutAdded: 3 }, at)).toEqual({
      tone: "ok",
      text: "Aktualizováno 15:24 · přibyly 3 platby z Revolutu",
    });
    expect(
      paymentsRefreshNote({ status: "ok", added: 0, revolutAdded: 0, revolutError: "Napojení na Revolut vypršelo." }, at),
    ).toEqual({
      tone: "error",
      text: "Aktualizováno 15:24 · Revolut: Napojení na Revolut vypršelo.",
    });
    expect(overviewRefreshNote("ok", at, { added: 0, revolutAdded: 0 }).text).toBe(
      "Aktualizováno 15:24 · nic nového",
    );
    expect(overviewRefreshNote("ok", at, { added: 2, revolutAdded: 2 }).text).toBe(
      "Aktualizováno 15:24 · přibyly 2 platby z Revolutu",
    );
  });
});
