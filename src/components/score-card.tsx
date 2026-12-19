"use client";

import { ChevronRight } from "lucide-react";
import { debtOverview, debtPillDetail, formatPoints, type DebtRecord } from "@/lib/debt-detail";
import { financeScore } from "@/lib/score";
import type { DebtInstallment } from "@/lib/wealth";

export function ScoreCard({
  freeCash,
  bankCash,
  income,
  spent,
  livingBudget,
  invested,
  owed,
  debts,
  installments,
  onOpenDebts,
}: {
  freeCash: number | null;
  bankCash: number | null;
  income: number;
  spent: number;
  livingBudget: number;
  invested: number | null;
  owed: number | null;
  debts: DebtRecord[];
  installments: DebtInstallment[];
  onOpenDebts: () => void;
}) {
  const result = financeScore({ freeCash, bankCash, income, spent, livingBudget, invested, owed });
  const score = result.score ?? 0;
  const radius = 28;
  const circ = 2 * Math.PI * radius;
  const dash = result.score == null ? 0 : (score / 100) * circ;
  const overview = debtOverview(debts, installments);

  return (
    <section className="surface mt-3 px-4 py-4">
      <h2 className="text-[15px] font-semibold text-[#8e8e93]">Jak mi to jde</h2>
      <div className="mt-2 flex items-center gap-4">
        <svg viewBox="0 0 72 72" className="h-[72px] w-[72px] shrink-0" aria-hidden="true">
          <circle cx="36" cy="36" r={radius} fill="none" stroke="#e5e5ea" strokeWidth="7" />
          <circle
            cx="36"
            cy="36"
            r={radius}
            fill="none"
            stroke="#007AFF"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={`${dash} ${circ}`}
            transform="rotate(-90 36 36)"
          />
          <text x="36" y="40" textAnchor="middle" fontSize="16" fontWeight="700" fill="#1c1c1e">
            {result.score == null ? "—" : result.score}
          </text>
        </svg>
        <div>
          <p className="text-[28px] leading-none font-bold tracking-[-0.03em]">{result.verdict}</p>
          <p className="mt-1 text-[13px] text-[#8e8e93]">
            {result.score == null ? "Skóre z tvých zůstatků, měsíce, investic a dluhů." : `Celkem ${formatPoints(result.score)}`}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {result.pillars.map((pillar) => {
          const detail = pillar.id === "dluhy" ? debtPillDetail(overview, owed) : pillar.detail;
          const body = (
            <>
              <span className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-[#8e8e93]">{pillar.label}</span>
                {pillar.id === "dluhy" && <ChevronRight size={16} className="text-[#c7c7cc]" />}
              </span>
              <span className="block text-[15px] font-bold tabular-nums">{formatPoints(pillar.score)}</span>
              <span className="block text-[12px] leading-snug text-[#8e8e93]">{detail}</span>
            </>
          );
          if (pillar.id === "dluhy") {
            return (
              <button
                key={pillar.id}
                type="button"
                onClick={onOpenDebts}
                className="min-h-11 rounded-2xl bg-[#f6f6f8] px-3 py-2 text-left"
              >
                {body}
              </button>
            );
          }
          return (
            <div key={pillar.id} className="rounded-2xl bg-[#f6f6f8] px-3 py-2">
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}
