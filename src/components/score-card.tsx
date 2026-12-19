"use client";

import { ChevronRight } from "lucide-react";
import { debtOverview, debtPillDetail, formatPoints, type DebtRecord } from "@/lib/debt-detail";
import { financeScore } from "@/lib/score";
import type { DebtInstallment } from "@/lib/wealth";

const BANDS = [
  { from: 0, to: 25, color: "#ff3b30" },
  { from: 25, to: 50, color: "#ff9500" },
  { from: 50, to: 70, color: "#ffcc00" },
  { from: 70, to: 85, color: "#a8e063" },
  { from: 85, to: 100, color: "#34c759" },
];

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
  const overview = debtOverview(debts, installments);

  return (
    <section className="surface mt-3 px-4 py-4">
      <h2 className="text-[15px] font-semibold text-[#8e8e93]">Jak mi to jde</h2>
      <ScoreGauge score={result.score} verdict={result.verdict} />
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
              <button key={pillar.id} type="button" onClick={onOpenDebts} className="min-h-11 rounded-2xl bg-[#f6f6f8] px-3 py-2 text-left">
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

function ScoreGauge({ score, verdict }: { score: number | null; verdict: string }) {
  const cx = 110;
  const cy = 108;
  const radius = 78;
  const value = score ?? 0;
  const angle = 180 - (Math.min(100, Math.max(0, value)) / 100) * 180;
  const needle = point(cx, cy, radius - 16, angle);

  return (
    <div className="mt-1 flex flex-col items-center">
      <svg viewBox="0 0 220 128" className="h-[128px] w-full max-w-[280px]" role="img" aria-label={score == null ? "Skóre zatím není" : `Skóre ${score} ze 100`}>
        {BANDS.map((band) => (
          <path
            key={band.from}
            d={arc(cx, cy, radius, band.from, band.to)}
            fill="none"
            stroke={band.color}
            strokeWidth="14"
            strokeLinecap="butt"
          />
        ))}
        {score != null && <line x1={cx} y1={cy} x2={needle.x} y2={needle.y} stroke="#1c1c1e" strokeWidth="3" strokeLinecap="round" />}
        <circle cx={cx} cy={cy} r="6" fill="#1c1c1e" />
        <text x="18" y="124" fill="#8e8e93" fontSize="11">0</text>
        <text x="196" y="124" fill="#8e8e93" fontSize="11">100</text>
      </svg>
      <p className="-mt-2 text-[34px] leading-none font-bold tabular-nums">{score == null ? "—" : score}</p>
      <p className="mt-1 rounded-full bg-[#f2f2f7] px-3 py-1 text-[15px] font-semibold">{verdict}</p>
    </div>
  );
}

function point(cx: number, cy: number, radius: number, angle: number) {
  const rad = (angle * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy - radius * Math.sin(rad) };
}

function arc(cx: number, cy: number, radius: number, from: number, to: number): string {
  const start = point(cx, cy, radius, 180 - (from / 100) * 180);
  const end = point(cx, cy, radius, 180 - (to / 100) * 180);
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 0 1 ${end.x} ${end.y}`;
}
