"use client";

import { useState } from "react";
import { CategoryMark } from "./category-mark";
import { NewCategorySheet } from "./new-category-sheet";
import { formatCrown, monthHeading } from "@/lib/format";
import { CrownTotal } from "./money-amount";
import { useFx } from "./fx-provider";
import { INCOME_CATEGORY_ID } from "@/lib/categories";
import { categoryBrowse, categoryTotals, spentInMonth, type CategoryBrowseRow } from "@/lib/select";
import type { AppState, Category } from "@/lib/types";

export function CategoriesScreen({
  state,
  now,
  onOpen,
  onCreate,
}: {
  state: AppState;
  now: Date;
  onOpen: (id: string) => void;
  onCreate: (categories: Category[]) => void;
}) {
  const fx = useFx();
  const browse = categoryBrowse(state, state.month, fx);
  const incomeRows = browse.visible.filter((row) => row.category.id === INCOME_CATEGORY_ID || row.category.parent_id === INCOME_CATEGORY_ID);
  const spendingRows = sortSpendingRows(
    browse.visible.filter((row) => row.category.id !== INCOME_CATEGORY_ID && row.category.parent_id !== INCOME_CATEGORY_ID),
  );
  const ranked = categoryTotals(state, state.month, fx).filter((item) => item.total > 0);
  const spent = spentInMonth(state, state.month, fx);
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  return (
    <div className="px-5 pt-3 pb-8">
      <h1 className="text-[28px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e]">Kategorie</h1>
      <p className="mt-2 text-[14px] text-[#8e8e93]">{monthHeading(state.month, now)} a letošní rok</p>
      {ranked.length > 0 && (
        <section className="surface mt-4 px-4 py-3">
          <p className="text-[13px] font-semibold text-[#8e8e93]">Kam šly peníze</p>
          <p className="mt-1 text-[22px] font-bold tabular-nums">{formatCrown(spent)}</p>
          <div className="mt-3 flex flex-col gap-2">
            {ranked.map((item) => {
              const share = spent > 0 ? Math.round((item.total / spent) * 100) : 0;
              return (
                <button key={item.category.id} type="button" onClick={() => onOpen(item.category.id)} className="min-h-11 text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[15px] font-semibold">{item.category.label}</span>
                    <span className="shrink-0 text-[14px] font-semibold tabular-nums">
                      {formatCrown(item.total, item.approx)} · {share} %
                    </span>
                  </span>
                  <span className="mt-1 block h-2 overflow-hidden rounded-full bg-[#e5e5ea]">
                    <span className="block h-full rounded-full bg-[#007AFF]" style={{ width: `${Math.max(share, 2)}%` }} />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
      <div className="surface mt-4 overflow-hidden">
        {spendingRows.map((row) => (
          <CategoryBrowseButton key={row.category.id} row={row} onOpen={onOpen} />
        ))}
      </div>
      {incomeRows.length > 0 && (
        <div className="mt-4">
          <h2 className="mb-1.5 px-1 text-[15px] text-[#8e8e93]">Příjmy tento měsíc</h2>
          <div className="surface overflow-hidden">
            {incomeRows.map((row) => (
              <CategoryBrowseButton key={row.category.id} row={row} onOpen={onOpen} />
            ))}
          </div>
        </div>
      )}
      {browse.hidden.length > 0 && (
        <div className="mt-4">
          <button
            type="button"
            aria-expanded={hiddenOpen}
            className="flex min-h-11 w-full items-center justify-between px-1 text-[15px] font-semibold text-[#8e8e93]"
            onClick={() => setHiddenOpen((open) => !open)}
          >
            Skryté ({browse.hidden.length})
            <span>{hiddenOpen ? "Skrýt" : "Ukázat"}</span>
          </button>
          {hiddenOpen && (
            <div className="surface overflow-hidden">
              {browse.hidden.map((row) => (
                <CategoryBrowseButton key={row.category.id} row={row} onOpen={onOpen} />
              ))}
            </div>
          )}
        </div>
      )}
      <button
        type="button"
        className="press mt-4 flex min-h-11 w-full items-center justify-center rounded-2xl bg-white text-[16px] font-semibold text-[#007AFF]"
        onClick={() => setCreating(true)}
      >
        + Nová kategorie
      </button>
      {creating && (
        <NewCategorySheet
          existing={state.settings.categories}
          onClose={() => setCreating(false)}
          onSave={(category, child) => {
            onCreate(child ? [category, child] : [category]);
            setCreating(false);
          }}
        />
      )}
    </div>
  );
}

function sortSpendingRows(rows: CategoryBrowseRow[]): CategoryBrowseRow[] {
  const roots = rows.filter((row) => row.depth === 0).sort((a, b) => b.monthCzk - a.monthCzk || a.category.label.localeCompare(b.category.label, "cs"));
  const ordered: CategoryBrowseRow[] = [];
  for (const root of roots) {
    ordered.push(root);
    ordered.push(...rows.filter((row) => row.depth === 1 && row.category.parent_id === root.category.id));
  }
  return ordered;
}

function CategoryBrowseButton({ row, onOpen }: { row: CategoryBrowseRow; onOpen: (id: string) => void }) {
  const child = row.depth === 1;
  return (
    <button
      type="button"
      onClick={() => onOpen(row.category.id)}
      className={`press flex min-h-11 w-full items-center gap-3 border-b border-black/[0.04] py-2.5 text-left last:border-b-0 ${child ? "pr-4 pl-10" : "px-4"}`}
    >
      {!child && <CategoryMark category={row.category} size={36} />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold text-[#1c1c1e]">{row.category.label}</span>
        {child && row.parentLabel && <span className="block truncate text-[12px] text-[#8e8e93]">{row.parentLabel}</span>}
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[16px] font-semibold"><CrownTotal value={row.monthCzk} approx={row.monthApprox} pending={row.pending} /></span>
        <span className="block text-[12px] text-[#8e8e93] tabular-nums">letos {formatCrown(row.yearCzk, row.yearApprox)}</span>
      </span>
    </button>
  );
}
