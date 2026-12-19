"use client";

import { Sheet, SheetClose, SheetContent } from "./ui/sheet";
import { formatKc } from "@/lib/format";
import { debtOverview, debtScoreExplanation, type DebtRecord } from "@/lib/debt-detail";
import type { DebtInstallment } from "@/lib/wealth";

export function DebtDetailSheet({
  open,
  onOpenChange,
  debts,
  installments,
  score,
  owed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  debts: DebtRecord[];
  installments: DebtInstallment[];
  score: number | null;
  owed: number | null;
}) {
  const overview = debtOverview(debts, installments);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Detail dluhů" description="Splátky, zbývající částka a datum doplacení.">
        {overview.cards.length === 0 ? (
          <p className="py-4 text-[16px] font-semibold">Žádné aktivní dluhy — čistý stůl.</p>
        ) : (
          <>
            <p className="text-[22px] font-bold tabular-nums">Zbývá celkem: {formatKc(overview.remainingCzk)}</p>
            <p className="mt-1 text-[15px]">Zbývá {overview.remainingCount} {overview.remainingCount === 1 ? "splátka" : overview.remainingCount < 5 ? "splátky" : "splátek"}</p>
            <p className="mt-1 text-[15px]">Doplaceno: {overview.payoffDate ? formatLong(overview.payoffDate) : "—"}</p>
            <p className="mt-3 text-[13px] leading-snug text-[#8e8e93]">
              {debtScoreExplanation({ score, owed, payoffDate: overview.payoffDate })}
            </p>
            <div className="mt-4 flex flex-col gap-3">
              {overview.cards.map((card) => (
                <section key={card.id} className="rounded-2xl bg-[#f6f6f8] px-3 py-3">
                  <p className="text-[16px] font-semibold">{card.title}</p>
                  <p className="mt-1 text-[15px] font-bold tabular-nums">Zbývá {formatKc(card.remainingCzk)}</p>
                  <p className="mt-1 text-[13px] text-[#8e8e93]">
                    {card.paidCount} z {card.totalCount} zaplaceno
                    {card.installmentCzk != null ? ` · splátka ${formatKc(card.installmentCzk)}` : ""}
                  </p>
                  <p className="text-[13px] text-[#8e8e93]">
                    Další {card.nextDue ? formatShort(card.nextDue) : "—"} · doplaceno {card.payoffDate ? formatLong(card.payoffDate) : "—"}
                  </p>
                  <ul className="mt-2">
                    {card.installments.map((row) => (
                      <li key={row.id} className="flex min-h-11 items-center justify-between gap-3 text-[15px]">
                        <span>{formatShort(row.due_date)}</span>
                        <span className="font-semibold tabular-nums">{formatKc(row.amount_czk)}</span>
                        <span className={`rounded-full px-2 py-1 text-[12px] font-semibold ${row.status === "Zaplaceno" ? "bg-[#e5f8ee] text-[#1f7a3a]" : "bg-white text-[#8e8e93]"}`}>
                          {row.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </>
        )}
        <SheetClose className="mt-4 flex min-h-11 w-full items-center justify-center rounded-2xl bg-[#f2f2f7] text-[16px] font-semibold text-[#007AFF]">
          Zavřít
        </SheetClose>
      </SheetContent>
    </Sheet>
  );
}

function formatShort(ymd: string): string {
  const [, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}.`;
}

function formatLong(ymd: string): string {
  const [year, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}
