"use client";

import { financeScore } from "@/lib/score";

export function ScoreCard({
  freeCash,
  income,
  spent,
  livingBudget,
  invested,
  owed,
}: {
  freeCash: number | null;
  income: number;
  spent: number;
  livingBudget: number;
  invested: number | null;
  owed: number | null;
}) {
  const result = financeScore({ freeCash, income, spent, livingBudget, invested, owed });
  const score = result.score ?? 0;
  const radius = 28;
  const circ = 2 * Math.PI * radius;
  const dash = result.score == null ? 0 : (score / 100) * circ;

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
          <p className="mt-1 text-[13px] text-[#8e8e93]">Skóre z tvých zůstatků, měsíce, investic a dluhů.</p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {result.pillars.map((pillar) => (
          <div key={pillar.id} className="rounded-2xl bg-[#f6f6f8] px-3 py-2">
            <p className="text-[12px] font-semibold text-[#8e8e93]">{pillar.label}</p>
            <p className="text-[15px] font-bold tabular-nums">{pillar.score == null ? "—" : pillar.score}</p>
            <p className="text-[12px] leading-snug text-[#8e8e93]">{pillar.detail}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
