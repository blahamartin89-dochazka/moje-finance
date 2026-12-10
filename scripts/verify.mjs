import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";

const chrome = process.env.CHROME_PATH || "/opt/google/chrome/chrome";
const base = process.env.APP_URL || "http://127.0.0.1:43123/";
const out = "/opt/cursor/artifacts";

const browser = await puppeteer.launch({
  executablePath: chrome,
  headless: "new",
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars"],
});

const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.emulateTimezone("Europe/Prague");
await page.evaluateOnNewDocument(() => {
  localStorage.clear();
});

const errors = [];
page.on("pageerror", (error) => errors.push(String(error)));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.goto(base, { waitUntil: "networkidle0" });
await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
await page.click("text/Platby");
await page.click("text/Měsíc");
await page.waitForSelector("text/Listopad");
await page.waitForSelector('[data-testid="unassigned-banner"]');

const banner = await page.$eval('[data-testid="unassigned-banner"]', (el) => el.textContent);
if (!banner.includes("3 platby k přiřazení")) throw new Error(`banner: ${banner}`);

await mkdir(out, { recursive: true });
await page.screenshot({ path: `${out}/prehled.png` });

await page.click('[data-testid="unassigned-banner"]');
await page.waitForSelector('[data-testid="assign-amount"]');
const amount = await page.$eval('[data-testid="assign-amount"]', (el) => el.textContent);
if (!amount.includes("300")) throw new Error(`assign amount: ${amount}`);
await page.screenshot({ path: `${out}/priradit.png` });

await page.click('[data-category="nakupy"]');
await page.waitForFunction(() => {
  const el = document.querySelector('[data-testid="assign-amount"]');
  return el && !el.textContent.includes("300");
});
const nextAmount = await page.$eval('[data-testid="assign-amount"]', (el) => el.textContent);
if (nextAmount.includes("300")) throw new Error("assignment did not advance");

await page.click("text/Výplata");
await page.waitForSelector('[data-testid="income-input"]');
const income = await page.$eval('[data-testid="income-input"]', (el) => el.value);
if (!income.replace(/\s/g, "").includes("67000")) throw new Error(`income: ${income}`);
const reserve = await page.$eval('[data-testid="alloc-reserve"]', (el) => el.textContent);
const invest = await page.$eval('[data-testid="alloc-invest"]', (el) => el.textContent);
if (!reserve.includes("14")) throw new Error(`reserve: ${reserve}`);
if (!invest.includes("14")) throw new Error(`invest: ${invest}`);
await page.screenshot({ path: `${out}/vyplata.png` });

await page.click("text/Nastavení");
await page.waitForSelector("text/Můj život");
await page.waitForSelector("text/peníze, investice a smlouvy");

await page.click("text/Platby");
await page.click("text/Měsíc");
await page.click('[aria-label="Předchozí měsíc"]');
await page.waitForFunction(() => !document.body.textContent.includes("H&M Hradec"));
await page.click('[aria-label="Další měsíc"]');
await page.waitForSelector("text/H&M Hradec");

await page.click("text/Přiřadit");
await page.click('[aria-label="Přidat hotovost"]');
await page.waitForSelector('[aria-label="Částka hotovosti"]');
await page.type('[aria-label="Částka hotovosti"]', "80");
await page.click('[data-category="restaurace"]');
await page.click("text/Přehled");
await page.waitForSelector("text/Hotovost");

if (errors.length) {
  console.error(errors.join("\n"));
  throw new Error("page errors");
}

console.log("ok", { banner, amount, nextAmount, income, reserve, invest });
await browser.close();
