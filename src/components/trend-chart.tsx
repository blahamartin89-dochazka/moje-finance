"use client";

import { useMemo, useState } from "react";
import { formatKc } from "@/lib/format";
import { buildTrend, trendExtent, type SnapshotPoint, type TrendMode } from "@/lib/wealth-trend";
import type { AccountBalance } from "@/lib/wealth";

const MODES: Array<{ id: TrendMode; label: string }> = [
  { id: "celkem", label: "Celkem" },
  { id: "hotovost", label: "Hotovost" },
  { id: "investice", label: "Investice" },
];

export function TrendChart({
  balances,
  snapshots,
  today,
  liveCash,
  liveInvestments,
  btcOnlyToday,
}: {
  balances: AccountBalance[];
  snapshots: SnapshotPoint[];
  today: string;
  liveCash: number | null;
  liveInvestments: number | null;
  btcOnlyToday: boolean;
}) {
  const [mode, setMode] = useState<TrendMode>("celkem");
  const [active, setActive] = useState<number | null>(null);
  const series = useMemo(
    () => buildTrend({ mode, balances, snapshots, today, liveCash, liveInvestments, btcOnlyToday }),
    [mode, balances, snapshots, today, liveCash, liveInvestments, btcOnlyToday],
  );
  const extent = trendExtent(series.points);
  const selected = active != null ? series.points[active] : extent?.latest ?? null;

  return (
    <section className="surface mt-3 px-4 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold text-[#8e8e93]">Vývoj v čase</h2>
        {selected && <p className="text-[15px] font-bold tabular-nums">{formatKc(selected.value)}</p>}
      </div>
      <div className="mt-3 flex gap-2">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setMode(item.id);
              setActive(null);
            }}
            className={`min-h-11 rounded-full px-3 text-[14px] font-semibold ${mode === item.id ? "bg-[#1c1c1e] text-white" : "bg-[#f2f2f7] text-[#1c1c1e]"}`}
          >
            {item.label}
          </button>
        ))}
      </div>
      {series.points.length === 0 ? (
        <p className="mt-4 text-[14px] text-[#8e8e93]">Zatím není z čeho křivku nakreslit.</p>
      ) : (
        <Chart points={series.points} active={active} onActive={setActive} />
      )}
      {extent && (
        <p className="mt-2 flex justify-between text-[12px] text-[#8e8e93]">
          <span>min {formatKc(extent.min.value)}</span>
          <span>max {formatKc(extent.max.value)}</span>
        </p>
      )}
      {series.note && <p className="mt-2 text-[12px] leading-snug text-[#8e8e93]">{series.note}</p>}
    </section>
  );
}

function Chart({
  points,
  active,
  onActive,
}: {
  points: Array<{ date: string; value: number }>;
  active: number | null;
  onActive: (index: number | null) => void;
}) {
  const width = 320;
  const height = 148;
  const padX = 8;
  const padY = 16;
  const values = points.map((point) => point.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const coords = points.map((point, index) => {
    const x = points.length === 1 ? width / 2 : padX + (index / (points.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (point.value - min) / span) * (height - padY * 2);
    return { x, y, point };
  });
  const line = smoothPath(coords);
  const area = `${line} L ${coords[coords.length - 1].x} ${height} L ${coords[0].x} ${height} Z`;
  const mark = active != null ? coords[active] : coords[coords.length - 1];

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="mt-3 h-[148px] w-full"
      role="img"
      aria-label="Vývoj v čase"
      onPointerDown={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * width;
        let best = 0;
        let dist = Infinity;
        coords.forEach((coord, index) => {
          const next = Math.abs(coord.x - x);
          if (next < dist) {
            dist = next;
            best = index;
          }
        });
        onActive(best);
      }}
    >
      <defs>
        <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#007AFF" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#007AFF" stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#trendFill)" />
      <path d={line} fill="none" stroke="#007AFF" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      {mark && <circle cx={mark.x} cy={mark.y} r="4.5" fill="#007AFF" stroke="white" strokeWidth="2" />}
      <text x={padX} y={height - 2} fill="#8e8e93" fontSize="10">
        {shortDate(points[0].date)}
      </text>
      <text x={width - padX} y={height - 2} textAnchor="end" fill="#8e8e93" fontSize="10">
        {shortDate(points[points.length - 1].date)}
      </text>
    </svg>
  );
}

function smoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return "";
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;
  let path = `M ${coords[0].x} ${coords[0].y}`;
  for (let index = 0; index < coords.length - 1; index += 1) {
    const current = coords[index];
    const next = coords[index + 1];
    const mid = (current.x + next.x) / 2;
    path += ` C ${mid} ${current.y}, ${mid} ${next.y}, ${next.x} ${next.y}`;
  }
  return path;
}

function shortDate(ymd: string): string {
  const [, month, day] = ymd.split("-");
  return `${Number(day)}. ${Number(month)}.`;
}
