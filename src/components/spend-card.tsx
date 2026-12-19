"use client";

import { useState } from "react";
import { formatKc } from "@/lib/format";
import { affordPurchase, parseSpendAmount, spendingVerdict } from "@/lib/spend-check";

const TONE: Record<string, string> = {
  green: "bg-[#e5f8ee] text-[#1f7a3a]",
  orange: "bg-[#fff4e5] text-[#9a5b00]",
  red: "bg-[#ffe5e3] text-[#c41e16]",
  unknown: "bg-[#f2f2f7] text-[#8e8e93]",
  yes: "bg-[#e5f8ee] text-[#1f7a3a]",
  careful: "bg-[#fff4e5] text-[#9a5b00]",
  no: "bg-[#ffe5e3] text-[#c41e16]",
};

export function SpendCard({
  totalCash,
  obligations,
  payday,
  now,
  pending,
}: {
  totalCash: number | null;
  obligations: number;
  payday: string | null;
  now: Date;
  pending: boolean;
}) {
  const [raw, setRaw] = useState("");
  const verdict = spendingVerdict({ totalCash, obligations, payday, now, pending });
  const amount = parseSpendAmount(raw);
  const afford = amount == null ? null : affordPurchase({ amount, totalCash, obligations, payday, now });

  return (
    <section className="surface mt-3 px-4 py-4">
      <h2 className="text-[15px] font-semibold text-[#8e8e93]">Můžu utrácet?</h2>
      <p className={`mt-2 inline-flex min-h-11 items-center rounded-full px-3 text-[16px] font-bold ${TONE[verdict.tone]}`}>
        {verdict.pill}
      </p>
      <p className="mt-2 text-[15px] leading-snug">{verdict.line}</p>
      {totalCash != null && (
        <p className="mt-1 text-[12px] text-[#8e8e93]">
          Na účtech {formatKc(totalCash)} − {payday ? `platby do ${shortDate(payday)}` : "platby v příštích 30 dnech"} ({formatKc(obligations)})
        </p>
      )}

      <label className="mt-4 block text-[13px] font-semibold text-[#8e8e93]" htmlFor="spend-amount">
        Můžu si to dovolit?
      </label>
      <input
        id="spend-amount"
        value={raw}
        onChange={(event) => setRaw(event.target.value)}
        inputMode="numeric"
        placeholder="2 500 Kč"
        aria-label="Kolik chceš utratit?"
        className="mt-1 h-12 w-full rounded-2xl bg-[#f2f2f7] px-4 text-[20px] font-semibold outline-none"
      />
      {amount != null && !afford && (
        <p className="mt-2 text-[14px] text-[#8e8e93]">Nejdřív potřebuju zůstatky účtů, pak řeknu, jestli si to můžeš dovolit.</p>
      )}
      {afford && (
        <div className="mt-2">
          <p className={`inline-flex min-h-11 items-center rounded-full px-3 text-[15px] font-bold ${TONE[afford.tone]}`}>{afford.badge}</p>
          <p className="mt-1 text-[14px]">{afford.line}</p>
        </div>
      )}
    </section>
  );
}

function shortDate(ymd: string): string {
  const [, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}.`;
}
