"use client";

import { useState } from "react";
import { CategoryMark } from "./category-mark";
import { Button } from "./ui/button";
import { formatKc, formatListDate, formatMoney } from "@/lib/format";
import { categoryReport, isRefund } from "@/lib/select";
import type { AppState, Category } from "@/lib/types";

export function CategoryDetail({
  state,
  category,
  now,
  onClose,
  onRename,
  onHidden,
}: {
  state: AppState;
  category: Category;
  now: Date;
  onClose: () => void;
  onRename: (label: string) => void;
  onHidden: (hidden: boolean) => void;
}) {
  const report = categoryReport(state, category.id, state.month);
  const [name, setName] = useState("");
  const [confirmHide, setConfirmHide] = useState(false);

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-[#f2f2f7] px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
      <button type="button" className="min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={onClose}>
        Zpět
      </button>
      <div className="mt-3 flex items-center gap-3">
        <CategoryMark category={category} size={48} />
        <h1 className="text-[28px] font-bold tracking-[-0.03em]">{category.label}</h1>
      </div>
      {category.hidden && <p className="mt-2 text-[13px] text-[#8e8e93]">Skrytá. Staré platby ji pořád mají.</p>}
      <div className="surface mt-4 px-4 py-4">
        <p className="text-[13px] text-[#8e8e93]">Tento měsíc</p>
        <p className="mt-1 text-[28px] leading-none font-bold tabular-nums">{formatKc(report.monthCzk)}</p>
        <p className="mt-3 text-[13px] text-[#8e8e93]">Letos</p>
        <p className="mt-1 text-[22px] font-bold tabular-nums">{formatKc(report.yearCzk)}</p>
      </div>
      <h2 className="mt-4 mb-1.5 px-1 text-[15px] text-[#8e8e93]">Platby</h2>
      <div className="surface overflow-hidden">
        {report.payments.length === 0 ? (
          <p className="px-4 py-6 text-[15px] text-[#8e8e93]">Letos v téhle kategorii nic.</p>
        ) : (
          report.payments.map((payment) => {
            const refund = isRefund(payment);
            return (
              <div key={payment.id} className="flex items-center gap-3 border-b border-black/[0.04] px-4 py-3 last:border-b-0">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{payment.merchant || "Platba"}</span>
                  <span className="text-[13px] text-[#8e8e93]">
                    {formatListDate(payment.booked_at, now)}
                    {refund ? " · vráceno" : ""}
                  </span>
                </span>
                <span className={`shrink-0 font-semibold tabular-nums ${refund ? "text-[#34C759]" : ""}`}>
                  {refund ? `−${formatMoney(payment.amount, payment.currency)}` : formatMoney(payment.amount, payment.currency)}
                </span>
              </div>
            );
          })
        )}
      </div>
      <label className="mt-4 block text-[13px] font-semibold text-[#8e8e93]">
        Přejmenovat
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Nový název"
          placeholder="Nový název"
          className="mt-1 h-11 w-full rounded-xl bg-white px-3 text-base font-normal text-[#1c1c1e] outline-none"
        />
      </label>
      <Button
        type="button"
        className="mt-3 w-full"
        onClick={() => {
          const label = name.trim();
          if (label) onRename(label);
        }}
      >
        Uložit název
      </Button>
      {confirmHide ? (
        <div className="mt-3 space-y-2">
          <p className="text-[14px] text-[#8e8e93]">
            {category.hidden ? "Znovu nabízet tuhle kategorii?" : "Přestane se nabízet. Už přiřazené platby zůstanou."}
          </p>
          <Button type="button" variant="secondary" className="w-full" onClick={() => onHidden(!category.hidden)}>
            {category.hidden ? "Zobrazit znovu" : "Skrýt"}
          </Button>
          <Button type="button" variant="secondary" className="w-full" onClick={() => setConfirmHide(false)}>
            Nechat být
          </Button>
        </div>
      ) : (
        <Button type="button" variant="secondary" className="mt-3 w-full" onClick={() => setConfirmHide(true)}>
          {category.hidden ? "Zobrazit znovu" : "Skrýt kategorii"}
        </Button>
      )}
    </div>
  );
}
