import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isLikelyDuplicate, parseCsobEmail, pragueLocalToIso } from "./parse";

const CARD_SUBJECT = "Moje info - Platba kartou";
const CARD_BODY =
  "dne 28.11.2026 18:16:39 byla autorizována transakce platební kartou. Částka transakce 300,00 CZK ... Místo Revolut**3978* Dublin IE Číslo karty *2598";

const AVIZO_SUBJECT = "Moje info - Avízo";
const AVIZO_BODY =
  "na účtu 213293054 zaúčtována transakce typu: Odchozí úhrada okamžitá ... Účet protistrany 3079675011/3030 ... Částka -123,00 CZK";

const INCOMING_BODY =
  "na účtu 213293054 zaúčtována transakce typu: Příchozí úhrada ... Účet protistrany 19-2000145399/0800 ... Částka 67 000,00 CZK";

describe("parseCsobEmail", () => {
  it("parses a card authorization", () => {
    const row = parseCsobEmail({ subject: CARD_SUBJECT, body: CARD_BODY });
    expect(row).not.toBeNull();
    expect(row).toMatchObject({
      amount: 300,
      currency: "CZK",
      merchant: "Revolut**3978* Dublin IE",
      card_last4: "2598",
      direction: "out",
      source: "csob_email",
      kind: "card_auth",
      category: null,
    });
    expect(row?.booked_at).toBe("2026-11-28T18:16:39+01:00");
    expect(Date.parse(row!.booked_at)).toBe(Date.parse("2026-11-28T17:16:39Z"));
  });

  it("parses an outgoing account notice and falls back to the email date", () => {
    const row = parseCsobEmail({
      subject: AVIZO_SUBJECT,
      body: AVIZO_BODY,
      receivedAt: "2026-11-28T19:02:00+01:00",
    });
    expect(row).toMatchObject({
      amount: 123,
      currency: "CZK",
      account: "213293054",
      merchant: "3079675011/3030",
      direction: "out",
      kind: "account_notice",
      card_last4: null,
      category: null,
      source: "csob_email",
    });
    expect(row?.note).toMatch(/Odchozí úhrada okamžitá/);
    expect(row?.booked_at).toBe("2026-11-28T18:02:00.000Z");
  });

  it("parses an incoming Příchozí úhrada", () => {
    const row = parseCsobEmail({
      subject: AVIZO_SUBJECT,
      body: INCOMING_BODY,
      receivedAt: "2026-11-27T08:00:00+01:00",
    });
    expect(row).toMatchObject({
      amount: 67000,
      currency: "CZK",
      direction: "in",
      account: "213293054",
      merchant: "19-2000145399/0800",
      kind: "account_notice",
    });
  });

  it("is idempotent for the same email", () => {
    const a = parseCsobEmail({ subject: CARD_SUBJECT, body: CARD_BODY });
    const b = parseCsobEmail({ subject: CARD_SUBJECT, body: CARD_BODY });
    expect(a?.external_id).toBe(b?.external_id);
    expect(a?.external_id).toContain("2598");
  });

  it("reads a fuller multiline message, including the counterparty name", () => {
    const row = parseCsobEmail({
      subject: AVIZO_SUBJECT,
      body: `
        <p>Vážený kliente,</p>
        <p>na účtu 213293054 zaúčtována transakce typu: Odchozí úhrada okamžitá</p>
        <p>Datum zaúčtování: 28.11.2026</p>
        <p>Účet protistrany: 3079675011/3030</p>
        <p>Název protistrany: Martin Novák</p>
        <p>Částka: -123,00 CZK</p>
        <p>Variabilní symbol: 998877</p>
      `,
    });
    expect(row).toMatchObject({
      amount: 123,
      direction: "out",
      merchant: "Martin Novák",
      account: "213293054",
      booked_at: "2026-11-28T12:00:00+01:00",
    });
    expect(row?.external_id).toContain("998877");
  });

  it("treats a negative card amount as money coming back", () => {
    const row = parseCsobEmail({
      subject: CARD_SUBJECT,
      body: "dne 1.12.2026 09:00:00 byla autorizována transakce platební kartou. Částka transakce -50,00 CZK Místo Shell Číslo karty *2598",
    });
    expect(row?.direction).toBe("in");
    expect(row?.amount).toBe(50);
  });

  it("marks an outgoing transfer to Trading 212 as a transfer", () => {
    const row = parseCsobEmail({
      subject: AVIZO_SUBJECT,
      body: "na účtu 213293054 zaúčtována transakce typu: Odchozí úhrada okamžitá ... Název protistrany: Trading 212 ... Částka -5000,00 CZK",
      receivedAt: "2026-12-09T10:00:00+01:00",
    });
    expect(row).toMatchObject({
      amount: 5000,
      direction: "out",
      merchant: "Trading 212",
      category: "prevod",
      kind: "account_notice",
    });
  });

  it("returns null for unrelated mail", () => {
    expect(parseCsobEmail({ subject: "Ahoj", body: "nic tu není" })).toBeNull();
  });
});

describe("duplicates", () => {
  const card = parseCsobEmail({ subject: CARD_SUBJECT, body: CARD_BODY })!;

  it("marks a later avízo with the same card, amount and a close time", () => {
    const notice = parseCsobEmail({
      subject: AVIZO_SUBJECT,
      body: "na účtu 213293054 zaúčtována transakce typu: Odchozí úhrada kartou ... Číslo karty *2598 ... Místo Revolut**3978* Dublin IE ... Částka -300,00 CZK ... Datum zaúčtování: 28.11.2026 20:02:11",
    })!;
    expect(notice.card_last4).toBe("2598");
    expect(notice.amount).toBe(300);
    expect(isLikelyDuplicate(card, notice)).toBe(true);
  });

  it("does not merge a different amount", () => {
    const other = parseCsobEmail({
      subject: AVIZO_SUBJECT,
      body: AVIZO_BODY,
      receivedAt: "2026-11-28T19:00:00+01:00",
    })!;
    expect(isLikelyDuplicate(card, other)).toBe(false);
  });

  it("does not merge the same card days later", () => {
    const later = parseCsobEmail({
      subject: CARD_SUBJECT,
      body: "dne 2.12.2026 18:16:39 byla autorizována transakce platební kartou. Částka transakce 300,00 CZK Místo Revolut Číslo karty *2598",
    })!;
    expect(isLikelyDuplicate(card, later)).toBe(false);
  });

  it("does not merge when the card is missing", () => {
    const notice = parseCsobEmail({
      subject: AVIZO_SUBJECT,
      body: AVIZO_BODY,
      receivedAt: card.booked_at,
    })!;
    expect(isLikelyDuplicate(card, notice)).toBe(false);
  });
});

describe("pragueLocalToIso", () => {
  it("uses CET in November and CEST in July", () => {
    expect(pragueLocalToIso(2026, 11, 28, 18, 16, 39)).toBe("2026-11-28T18:16:39+01:00");
    expect(pragueLocalToIso(2026, 7, 15, 12, 0, 0)).toBe("2026-07-15T12:00:00+02:00");
  });
});

describe("vendored edge parser", () => {
  it("matches the module the app tests", () => {
    const source = readFileSync(path.join(process.cwd(), "src/lib/csob/parse.ts"), "utf8");
    const vendored = readFileSync(
      path.join(process.cwd(), "supabase/functions/import_transaction/parse.ts"),
      "utf8",
    );
    expect(vendored).toBe(source);
  });
});
