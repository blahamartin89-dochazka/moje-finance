"use client";

import { CategoryMark } from "./category-mark";
import { DonutChart } from "./donut-chart";
import { formatCrown } from "@/lib/format";
import type { Category } from "@/lib/types";

export function SpendDonutCard({
  rows,
  total,
  onOpenCategory,
}: {
  rows: Array<{ category: Category; total: number; approx: boolean }>;
  total: number;
  onOpenCategory?: (id: string) => void;
}) {
  const slices = rows
    .filter((row) => row.total > 0)
    .map((row) => ({
      id: row.category.id,
      label: row.category.label,
      value: row.total,
      color: row.category.color,
    }));

  return (
    <section className="surface mt-3 px-4 py-4" data-testid="spend-donut">
      <h2 className="text-[15px] font-semibold text-[#8e8e93]">Útrata podle kategorií</h2>
      {slices.length === 0 ? (
        <p className="mt-3 text-[15px] text-[#8e8e93]">V tomhle měsíci zatím žádná útrata.</p>
      ) : (
        <>
          <div className="mt-3">
            <DonutChart slices={slices} total={total} />
          </div>
          <ul className="mt-3">
            {slices.map((slice) => {
              const share = total > 0 ? Math.round((slice.value / total) * 100) : 0;
              const category = rows.find((row) => row.category.id === slice.id)?.category;
              return (
                <li key={slice.id}>
                  <button
                    type="button"
                    className="flex min-h-11 w-full items-center gap-3 py-1.5 text-left"
                    onClick={() => onOpenCategory?.(slice.id)}
                  >
                    {category ? <CategoryMark category={category} size={32} /> : <span className="h-3 w-3 rounded-full" style={{ background: slice.color }} />}
                    <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{slice.label}</span>
                    <span className="shrink-0 text-right">
                      <span className="block text-[15px] font-semibold tabular-nums">{formatCrown(slice.value)}</span>
                      <span className="block text-[12px] text-[#8e8e93]">{share} %</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
