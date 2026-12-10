"use client";

import { useState } from "react";
import { CategoryMark } from "./category-mark";
import { IconPicker } from "./icon-picker";
import { NewCategorySheet } from "./new-category-sheet";
import { Button } from "./ui/button";
import { CATEGORY_COLORS } from "@/lib/categories";
import { formatKc, formatListDate, formatMoney, monthKeyOf } from "@/lib/format";
import { categoryReport, isRefund } from "@/lib/select";
import type { AppState, Category, CategoryIcon } from "@/lib/types";

export function CategoryDetail({
  state,
  category,
  now,
  onClose,
  onRename,
  onHidden,
  onCreate,
  onOpenPayment,
}: {
  state: AppState;
  category: Category;
  now: Date;
  onClose: () => void;
  onRename: (id: string, patch: { label?: string; icon?: CategoryIcon; color?: string; tint?: string }) => void;
  onHidden: (id: string, hidden: boolean) => void;
  onCreate: (category: Category) => void;
  onOpenPayment: (id: string) => void;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const [addingChild, setAddingChild] = useState(false);
  const report = categoryReport(state, category.id, state.month);
  const children = state.settings.categories.filter((item) => item.parent_id === category.id);
  const [confirmHide, setConfirmHide] = useState(false);
  const target = focus ? state.settings.categories.find((item) => item.id === focus) ?? category : category;
  const shown = focus ? report.payments.filter((payment) => payment.category === focus) : report.payments;
  const monthPayments = report.payments.filter((payment) => monthKeyOf(payment.booked_at) === state.month);
  const lines = [
    { id: category.id, label: "Bez podkategorie" },
    ...children.map((item) => ({ id: item.id, label: item.hidden ? `${item.label} (skrytá)` : item.label })),
  ].map((line) => {
    const amount = monthPayments
      .filter((payment) => payment.category === line.id && (payment.currency || "CZK").toUpperCase() === "CZK")
      .reduce((sum, payment) => sum + (payment.direction === "in" ? -payment.amount : payment.amount), 0);
    return { ...line, amount: Math.round(amount) };
  }).filter((line) => line.amount !== 0 || line.id !== category.id);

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
      {children.length > 0 && (
        <div className="mt-3 space-y-1">
          {lines.map((line) => (
            <button key={line.id} type="button" onClick={() => setFocus(focus === line.id ? null : line.id)} className={`flex min-h-11 w-full items-center justify-between rounded-2xl px-3 text-left ${focus === line.id ? "bg-[#e8f1ff]" : "bg-white"}`}>
              <span className="text-[15px] font-semibold">{line.label}</span>
              <span className="text-[15px] font-semibold tabular-nums">
                {formatKc(line.amount)} · {report.monthCzk ? `${Math.round((line.amount / report.monthCzk) * 100)} %` : "0 %"}
              </span>
            </button>
          ))}
        </div>
      )}
      <h2 className="mt-4 mb-1.5 px-1 text-[15px] text-[#8e8e93]">{focus ? "Platby v podkategorii" : "Platby"}</h2>
      <div className="surface overflow-hidden">
        {shown.length === 0 ? (
          <p className="px-4 py-6 text-[15px] text-[#8e8e93]">Letos v téhle kategorii nic.</p>
        ) : (
          shown.map((payment) => {
            const refund = isRefund(payment, state.settings.categories);
            return (
              <button
                key={payment.id}
                type="button"
                onClick={() => onOpenPayment(payment.id)}
                className="press flex min-h-11 w-full items-center gap-3 border-b border-black/[0.04] px-4 py-3 text-left last:border-b-0"
              >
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
              </button>
            );
          })
        )}
      </div>
      <CategoryEditor key={target.id} category={target} onRename={onRename} />
      {!category.parent_id && category.id !== "prevod" && (
        <button type="button" className="mt-3 min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={() => setAddingChild(true)}>
          + Podkategorie
        </button>
      )}
      {addingChild && (
        <NewCategorySheet
          existing={state.settings.categories}
          parent={category}
          onClose={() => setAddingChild(false)}
          onSave={(created) => {
            onCreate(created);
            setAddingChild(false);
          }}
        />
      )}
      {confirmHide ? (
        <div className="mt-3 space-y-2">
          <p className="text-[14px] text-[#8e8e93]">
            {category.hidden ? "Znovu nabízet tuhle kategorii?" : "Přestane se nabízet. Už přiřazené platby zůstanou."}
          </p>
          <Button type="button" variant="secondary" className="w-full" onClick={() => onHidden(target.id, !target.hidden)}>
            {target.hidden ? "Zobrazit znovu" : "Skrýt"}
          </Button>
          <Button type="button" variant="secondary" className="w-full" onClick={() => setConfirmHide(false)}>
            Nechat být
          </Button>
        </div>
      ) : (
        <Button type="button" variant="secondary" className="mt-3 w-full" onClick={() => setConfirmHide(true)}>
          {target.hidden ? "Zobrazit znovu" : focus ? "Skrýt podkategorii" : "Skrýt kategorii"}
        </Button>
      )}
    </div>
  );
}

function CategoryEditor({
  category,
  onRename,
}: {
  category: Category;
  onRename: (id: string, patch: { label?: string; icon?: CategoryIcon; color?: string; tint?: string }) => void;
}) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<CategoryIcon>(category.icon);
  const [color, setColor] = useState(category.color);
  const [tint, setTint] = useState(category.tint);

  function save() {
    const label = name.trim();
    const patch: { label?: string; icon?: CategoryIcon; color?: string; tint?: string } = {};
    if (label && label !== category.label) patch.label = label;
    if (icon !== category.icon) patch.icon = icon;
    if (color !== category.color || tint !== category.tint) {
      patch.color = color;
      patch.tint = tint;
    }
    if (Object.keys(patch).length === 0) return;
    onRename(category.id, patch);
    setName("");
  }

  return (
    <div className="mt-4">
      <p className="text-[13px] font-semibold text-[#8e8e93]">{category.parent_id ? `Upravuješ ${category.label}` : "Upravit kategorii"}</p>
      <label className="mt-2 block text-[13px] font-semibold text-[#8e8e93]">
        Přejmenovat
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Nový název"
          placeholder={category.label}
          className="mt-1 h-11 w-full rounded-xl bg-white px-3 text-base font-normal text-[#1c1c1e] outline-none"
        />
      </label>
      <p className="mt-4 text-[13px] font-semibold text-[#8e8e93]">Ikona</p>
      <IconPicker icon={icon} color={color} tint={tint} onIcon={setIcon} />
      <p className="mt-4 text-[13px] font-semibold text-[#8e8e93]">Barva</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {CATEGORY_COLORS.map((item, index) => (
          <button
            key={item.color}
            type="button"
            aria-label={`Barva ${index + 1}`}
            onClick={() => {
              setColor(item.color);
              setTint(item.tint);
            }}
            className={`h-11 w-11 rounded-full ${color === item.color ? "ring-2 ring-[#1c1c1e] ring-offset-2" : ""}`}
            style={{ background: item.color }}
          />
        ))}
      </div>
      <Button type="button" className="mt-3 w-full" onClick={save}>
        Uložit
      </Button>
    </div>
  );
}
