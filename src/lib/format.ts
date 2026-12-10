import { pragueLocalToIso } from "./csob/parse";

const PRAGUE = "Europe/Prague";

export type PragueParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function pragueParts(date: Date): PragueParts {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: PRAGUE,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const part of fmt.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour),
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function pragueMonthKey(date: Date): string {
  const p = pragueParts(date);
  return `${p.year}-${pad2(p.month)}`;
}

export function pragueYmd(date: Date): string {
  const p = pragueParts(date);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function monthKeyOf(iso: string): string {
  return pragueMonthKey(new Date(iso));
}

export function monthTitle(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const name = new Intl.DateTimeFormat("cs-CZ", {
    month: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(y, m - 1, 15)));
  return name.charAt(0).toUpperCase() + name.slice(1);
}

export function monthHeading(monthKey: string, now = new Date()): string {
  const title = monthTitle(monthKey);
  if (monthKey.slice(0, 4) === pragueMonthKey(now).slice(0, 4)) return title;
  return `${title} ${monthKey.slice(0, 4)}`;
}

export function shiftMonth(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

/** Calendar day `daysAgo` before `now` in Prague, pinned inside the current month. */
export function daysAgoIso(now: Date, daysAgo: number, hour: number, minute: number): string {
  const p = pragueParts(now);
  const target = new Date(Date.UTC(p.year, p.month - 1, p.day));
  target.setUTCDate(target.getUTCDate() - daysAgo);
  const sameMonth = target.getUTCMonth() + 1 === p.month && target.getUTCFullYear() === p.year;
  if (!sameMonth) {
    const day = Math.min(p.day, Math.max(1, (daysAgo % 5) + 1));
    return pragueLocalToIso(p.year, p.month, day, hour, minute, 0);
  }
  return pragueLocalToIso(
    target.getUTCFullYear(),
    target.getUTCMonth() + 1,
    target.getUTCDate(),
    hour,
    minute,
    0,
  );
}

export function hoursAgoIso(now: Date, hours: number): string {
  return new Date(now.getTime() - hours * 60 * 60 * 1000).toISOString();
}

export function formatKc(value: number, withUnit = true): string {
  const formatted = new Intl.NumberFormat("cs-CZ", {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
  return withUnit ? `${formatted}\u00a0Kč` : formatted;
}

export function formatCrown(value: number, approx = false): string {
  return `${approx ? "≈ " : ""}${formatKc(value)}`;
}

const CURRENCY_LABEL: Record<string, string> = { PLN: "zł", EUR: "€", USD: "$", GBP: "£", HUF: "Ft" };

/** Original foreign amount, for the small line under the crown figure. */
export function formatOriginal(amount: number, currency: string | null | undefined): string {
  const code = (currency || "CZK").toUpperCase();
  const formatted = new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
  return `${formatted}\u00a0${CURRENCY_LABEL[code] ?? code}`;
}

/** Crowns stay in Kč. Any other currency keeps its own code, so zloty are never shown as koruny. */
export function formatMoney(amount: number, currency: string | null | undefined): string {
  const code = (currency || "CZK").toUpperCase();
  if (code === "CZK") return formatKc(amount);
  const formatted = new Intl.NumberFormat("cs-CZ", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
    .format(amount)
    .replace(/[\u00a0\u202f]/g, "\u00a0");
  return `${formatted}\u00a0${code}`;
}

export function parseMoney(raw: string): number | null {
  const t = raw.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (t === "" || t === ".") return 0;
  if (!/^\d+(\.\d{0,2})?$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

export function queueLabel(n: number): string {
  const form = new Intl.PluralRules("cs").select(n);
  if (form === "one") return `${n} platba k přiřazení`;
  if (form === "few") return `${n} platby k přiřazení`;
  return `${n} plateb k přiřazení`;
}

export function shortPlace(merchant: string | null | undefined): string {
  if (!merchant) return "";
  const cut = merchant.split("*")[0].replace(/\s+/g, " ").trim();
  const stripped = cut.replace(/\s+[A-Z]{2}$/, "").trim();
  return stripped || merchant.trim();
}

export function formatListDate(iso: string, now: Date): string {
  const when = new Date(iso);
  if (pragueYmd(when) === pragueYmd(now)) return "Dnes";
  const p = pragueParts(when);
  return `${p.day}. ${p.month}.`;
}

export function formatAssignWhen(iso: string, now: Date): string {
  const diff = now.getTime() - new Date(iso).getTime();
  if (diff > -60_000 && diff < 15 * 60 * 1000) return "právě teď";
  const when = new Date(iso);
  const p = pragueParts(when);
  const time = `${pad2(p.hour)}:${pad2(p.minute)}`;
  if (pragueYmd(when) === pragueYmd(now)) return `dnes ${time}`;
  return `${p.day}. ${p.month}.`;
}
