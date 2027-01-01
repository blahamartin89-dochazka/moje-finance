"use client";

import { useState } from "react";
import { CategoryMark } from "./category-mark";
import { IconPicker } from "./icon-picker";
import { NewCategorySheet } from "./new-category-sheet";
import { Button } from "./ui/button";
import { asksForSubcategory, assignChoices, childCategories, CATEGORY_COLORS, subcategoryMoveTargets } from "@/lib/categories";
import { formatCrown, formatListDate, monthKeyOf, shortPlace } from "@/lib/format";
import { crownQuote } from "@/lib/fx";
import { MoneyAmount } from "./money-amount";
import { useFx } from "./fx-provider";
import { categoryReport, incomeDetailLabel, isRefund, paymentRole, paymentRoleLabel } from "@/lib/select";
import { isIncomeCategory } from "@/lib/categories";
import type { AppState, Category, CategoryIcon } from "@/lib/types";

export function CategoryDetail({
  state,
  category,
  now,
  onClose,
  onRename,
  onSaved,
  onReparent,
  onHidden,
  onCreate,
  onOpenPayment,
  onMove,
}: {
  state: AppState;
  category: Category;
  now: Date;
  onClose: () => void;
  onRename: (id: string, patch: { label?: string; icon?: CategoryIcon; color?: string; tint?: string }) => void;
  onSaved: () => void;
  onReparent: (id: string, parentId: string) => void;
  onHidden: (id: string, hidden: boolean) => void;
  onCreate: (category: Category) => void;
  onOpenPayment: (id: string) => void;
  onMove: (ids: string[], categoryId: string, created?: Category[]) => void;
}) {
  const [focus, setFocus] = useState<string | null>(null);
  const [addingChild, setAddingChild] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [movingIds, setMovingIds] = useState<string[] | null>(null);
  const fx = useFx();
  const report = categoryReport(state, category.id, state.month, fx);
  const children = state.settings.categories.filter((item) => item.parent_id === category.id);
  const [confirmHide, setConfirmHide] = useState(false);
  const target = focus ? state.settings.categories.find((item) => item.id === focus) ?? category : category;
  const shown = focus ? report.payments.filter((payment) => payment.category === focus) : report.payments;
  const monthPayments = report.payments.filter((payment) => monthKeyOf(payment.booked_at) === state.month);
  const lines = [
    { id: category.id, label: "Bez podkategorie" },
    ...children.map((item) => ({ id: item.id, label: item.hidden ? `${item.label} (skrytá)` : item.label })),
  ].map((line) => {
    const slot = monthPayments.filter((payment) => payment.category === line.id).reduce(
      (sum, payment) => {
        const quote = crownQuote(payment.amount, payment.currency, payment.booked_at, fx);
        if (quote.status === "loading") return { ...sum, pending: true };
        if (quote.status === "unknown") return sum;
        const sign = isRefund(payment, state.settings.categories) ? -1 : 1;
        return { amount: sum.amount + sign * quote.czk, approx: sum.approx || quote.status === "converted", pending: sum.pending };
      },
      { amount: 0, approx: false, pending: false },
    );
    return { ...line, amount: Math.round(slot.amount), approx: slot.approx, pending: slot.pending };
  }).filter((line) => line.amount !== 0 || line.pending || line.id !== category.id);

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-[#f2f2f7] px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
      <div className="flex items-center justify-between">
        <button type="button" className="min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={onClose}>
          Zpět
        </button>
        <button type="button" aria-label="Zavřít" className="grid h-11 w-11 place-items-center rounded-full bg-white text-[22px] leading-none text-[#1c1c1e]" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="mt-3 flex items-center gap-3">
        <CategoryMark category={category} size={48} />
        <h1 className="text-[28px] font-bold tracking-[-0.03em]">{category.label}</h1>
      </div>
      {category.hidden && <p className="mt-2 text-[13px] text-[#8e8e93]">Skrytá. Staré platby ji pořád mají.</p>}
      <div className="surface mt-4 px-4 py-4">
        <p className="text-[13px] text-[#8e8e93]">Tento měsíc</p>
        <p className="mt-1 text-[28px] leading-none font-bold tabular-nums">{formatCrown(report.monthCzk, report.monthApprox)}</p>
        {report.monthPending && <p className="mt-1 text-[12px] text-[#8e8e93]">kurz se načítá</p>}
        <p className="mt-3 text-[13px] text-[#8e8e93]">Letos</p>
        <p className="mt-1 text-[22px] font-bold tabular-nums">{formatCrown(report.yearCzk, report.yearApprox)}</p>
      </div>
      {children.length > 0 && (
        <div className="mt-3 space-y-1">
          {lines.map((line) => (
            <button key={line.id} type="button" onClick={() => setFocus(focus === line.id ? null : line.id)} className={`flex min-h-11 w-full items-center justify-between rounded-2xl px-3 text-left ${focus === line.id ? "bg-[#e8f1ff]" : "bg-white"}`}>
              <span className="text-[15px] font-semibold">{line.label}</span>
              <span className="text-[15px] font-semibold tabular-nums">
                {formatCrown(line.amount, line.approx)} · {report.monthCzk ? `${Math.round((line.amount / report.monthCzk) * 100)} %` : "0 %"}
              </span>
            </button>
          ))}
        </div>
      )}
      <div className="mt-4 mb-1.5 flex items-center justify-between px-1">
        <h2 className="text-[15px] text-[#8e8e93]">{focus ? "Platby v podkategorii" : "Platby"}</h2>
        {shown.length > 0 && (
          <button
            type="button"
            className="min-h-11 px-2 text-[15px] font-semibold text-[#007AFF]"
            onClick={() => {
              setSelecting((on) => !on);
              setSelected([]);
            }}
          >
            {selecting ? "Zrušit" : "Vybrat"}
          </button>
        )}
      </div>
      <div className="surface overflow-hidden">
        {shown.length === 0 ? (
          <p className="px-4 py-6 text-[15px] text-[#8e8e93]">Letos v téhle kategorii nic.</p>
        ) : (
          shown.map((payment) => {
            const role = paymentRole(payment, state.settings.categories);
            const roleLabel = paymentRoleLabel(role, null, { incomeDetail: incomeDetailLabel(payment, state.settings.categories) });
            const picked = selected.includes(payment.id);
            return (
              <button
                key={payment.id}
                type="button"
                aria-pressed={selecting ? picked : undefined}
                onClick={() => {
                  if (selecting) {
                    setSelected((ids) => (ids.includes(payment.id) ? ids.filter((id) => id !== payment.id) : [...ids, payment.id]));
                    return;
                  }
                  setMovingIds([payment.id]);
                }}
                className={`press flex min-h-11 w-full items-center gap-3 border-b border-black/[0.04] px-4 py-3 text-left last:border-b-0 ${picked ? "bg-[#e8f1ff]" : ""}`}
              >
                {selecting && (
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border ${picked ? "border-[#007AFF] bg-[#007AFF] text-white" : "border-[#c7c7cc]"}`}>
                    {picked ? "✓" : ""}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold">{payment.merchant || "Platba"}</span>
                  <span className="text-[13px] text-[#8e8e93]">
                    {formatListDate(payment.booked_at, now)}
                    {role === "spend" ? "" : ` · ${roleLabel}`}
                  </span>
                </span>
                <span className="shrink-0">
                  <MoneyAmount amount={payment.amount} currency={payment.currency} bookedAt={payment.booked_at} refund={role === "refund"} income={role === "income" && isIncomeCategory(state.settings.categories, payment.category)} />
                </span>
              </button>
            );
          })
        )}
      </div>
      {selecting && selected.length > 0 && (
        <button
          type="button"
          className="press mt-3 flex h-11 w-full items-center justify-center rounded-full bg-[#007AFF] text-[16px] font-semibold text-white"
          onClick={() => setMovingIds(selected)}
        >
          Přesunout {selected.length}
        </button>
      )}
      <CategoryEditor
        key={target.id}
        category={target}
        categories={state.settings.categories}
        onRename={onRename}
        onSaved={onSaved}
        onReparent={onReparent}
      />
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
      {movingIds && (
        <MoveSheet
          state={state}
          root={category.parent_id ? state.settings.categories.find((item) => item.id === category.parent_id) ?? category : category}
          ids={movingIds}
          onClose={() => setMovingIds(null)}
          onMove={(categoryId, created) => {
            onMove(movingIds, categoryId, created);
            setMovingIds(null);
            setSelecting(false);
            setSelected([]);
          }}
          onEdit={
            movingIds.length === 1
              ? () => {
                  const id = movingIds[0];
                  setMovingIds(null);
                  if (id) onOpenPayment(id);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function MoveSheet({
  state,
  root,
  ids,
  onClose,
  onMove,
  onEdit,
}: {
  state: AppState;
  root: Category;
  ids: string[];
  onClose: () => void;
  onMove: (categoryId: string, created?: Category[]) => void;
  onEdit?: () => void;
}) {
  const [mode, setMode] = useState<"family" | "other">("family");
  const [otherParent, setOtherParent] = useState<string | null>(null);
  const [creating, setCreating] = useState<null | "child" | "parent">(null);
  const payments = state.transactions.filter((row) => ids.includes(row.id));
  const parentId = mode === "other" ? otherParent : root.id;
  const parent = parentId ? state.settings.categories.find((item) => item.id === parentId) ?? root : root;
  const kids = parentId && parent.id !== "prevod" ? childCategories(state.settings.categories, parent.id) : [];
  const currentIds = new Set(payments.map((row) => row.category));
  const single = currentIds.size === 1 ? [...currentIds][0] : null;
  const title =
    payments.length === 1
      ? shortPlace(payments[0]?.merchant) || "Platba"
      : `${payments.length} ${payments.length < 5 ? "platby" : "plateb"}`;
  const createParent = mode === "other" ? (otherParent ? parent : null) : root.id === "prevod" ? null : root;

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="Zavřít" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] bg-white px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#e5e5ea]" />
        <h2 className="text-[20px] font-bold tracking-tight">{title}</h2>
        <p className="mt-1 text-[14px] text-[#8e8e93]">{mode === "other" && !otherParent ? "Jiná kategorie" : parent.label}</p>
        <div className="mt-4 space-y-2">
          {mode === "other" && !otherParent
            ? assignChoices(state.settings.categories, payments.every((row) => row.direction === "in") ? "in" : "out").map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (asksForSubcategory(state.settings.categories, item.id)) {
                      setOtherParent(item.id);
                      return;
                    }
                    onMove(item.id);
                  }}
                  className="press flex min-h-11 w-full items-center gap-3 rounded-2xl bg-[#f6f6f8] px-3 text-left text-[16px] font-semibold"
                >
                  <CategoryMark category={item} size={32} />
                  {item.label}
                </button>
              )).concat(
                <button
                  key="nova"
                  type="button"
                  onClick={() => setCreating("parent")}
                  className="press flex min-h-11 w-full items-center rounded-2xl bg-[#f6f6f8] px-3 text-left text-[16px] font-semibold text-[#007AFF]"
                >
                  + Nová kategorie
                </button>,
              )
            : (
              <>
                {kids.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onMove(item.id)}
                    className={`press flex min-h-[52px] w-full items-center rounded-2xl px-4 text-left text-[17px] font-semibold ${single === item.id ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`}
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onMove(parent.id)}
                  className={`press flex min-h-[52px] w-full items-center rounded-2xl px-4 text-left text-[17px] font-semibold ${single === parent.id ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`}
                >
                  Jen tuto kategorii
                </button>
                {createParent && (
                  <button type="button" onClick={() => setCreating("child")} className="press flex min-h-[52px] w-full items-center rounded-2xl bg-[#f6f6f8] px-4 text-left text-[17px] font-semibold text-[#007AFF]">
                    + Nová podkategorie
                  </button>
                )}
              </>
            )}
        </div>
        <div className="mt-3">
          {mode === "family" ? (
            <>
              <button type="button" className="flex min-h-11 w-full items-center text-[15px] font-semibold text-[#007AFF]" onClick={() => setMode("other")}>
                Jiná kategorie…
              </button>
              {onEdit && (
                <button type="button" className="flex min-h-11 w-full items-center text-[15px] font-semibold text-[#8e8e93]" onClick={onEdit}>
                  Upravit platbu…
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              className="flex min-h-11 w-full items-center text-[15px] font-semibold text-[#007AFF]"
              onClick={() => (otherParent ? setOtherParent(null) : setMode("family"))}
            >
              Zpět
            </button>
          )}
          <button type="button" className="flex min-h-11 w-full items-center text-[15px] font-semibold text-[#8e8e93]" onClick={onClose}>
            Zavřít
          </button>
        </div>
      </div>
      {creating && (
        <div className="fixed inset-y-0 left-1/2 z-[60] w-full max-w-[430px] -translate-x-1/2">
          <NewCategorySheet
            existing={state.settings.categories}
            parent={creating === "child" ? createParent ?? undefined : undefined}
            onClose={() => setCreating(null)}
            onSave={(created, child) => onMove((child ?? created).id, child ? [created, child] : [created])}
          />
        </div>
      )}
    </div>
  );
}

function CategoryEditor({
  category,
  categories,
  onRename,
  onSaved,
  onReparent,
}: {
  category: Category;
  categories: Category[];
  onRename: (id: string, patch: { label?: string; icon?: CategoryIcon; color?: string; tint?: string }) => void;
  onSaved: () => void;
  onReparent: (id: string, parentId: string) => void;
}) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState<CategoryIcon>(category.icon);
  const [color, setColor] = useState(category.color);
  const [tint, setTint] = useState(category.tint);
  const [pickingParent, setPickingParent] = useState(false);
  const [pendingParent, setPendingParent] = useState<Category | null>(null);
  const targets = category.parent_id ? subcategoryMoveTargets(categories, category.id) : [];

  function save() {
    const label = name.trim();
    const patch: { label?: string; icon?: CategoryIcon; color?: string; tint?: string } = {};
    if (label && label !== category.label) patch.label = label;
    if (icon !== category.icon) patch.icon = icon;
    if (color !== category.color || tint !== category.tint) {
      patch.color = color;
      patch.tint = tint;
    }
    if (Object.keys(patch).length > 0) onRename(category.id, patch);
    setName("");
    onSaved();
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
      {category.parent_id && (
        <button
          type="button"
          className="mt-3 flex min-h-12 w-full items-center justify-center rounded-2xl bg-white text-[16px] font-semibold text-[#007AFF]"
          onClick={() => {
            setPendingParent(null);
            setPickingParent(true);
          }}
        >
          Přesunout pod jinou kategorii
        </button>
      )}
      {pickingParent && (
        <div className="fixed inset-0 z-50">
          <button type="button" aria-label="Zavřít" className="absolute inset-0 bg-black/40" onClick={() => { setPickingParent(false); setPendingParent(null); }} />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] bg-white px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#e5e5ea]" />
            {pendingParent ? (
              <>
                <h2 className="text-[20px] font-bold tracking-tight">Přesunout {category.label} pod {pendingParent.label}?</h2>
                <p className="mt-2 text-[15px] leading-5 text-[#8e8e93]">Platby zůstanou v {category.label.endsWith("ie") ? `${category.label.slice(0, -1)}i` : category.label}.</p>
                <button
                  type="button"
                  className="mt-4 flex min-h-12 w-full items-center justify-center rounded-full bg-[#007AFF] text-[16px] font-semibold text-white"
                  onClick={() => {
                    onReparent(category.id, pendingParent.id);
                    setPickingParent(false);
                    setPendingParent(null);
                    onSaved();
                  }}
                >
                  Přesunout
                </button>
                <button
                  type="button"
                  className="mt-2 flex min-h-12 w-full items-center justify-center rounded-full bg-[#f2f2f7] text-[16px] font-semibold"
                  onClick={() => setPendingParent(null)}
                >
                  Zrušit
                </button>
              </>
            ) : (
              <>
                <h2 className="text-[20px] font-bold tracking-tight">Kam přesunout {category.label}?</h2>
                <div className="mt-4 space-y-2">
                  {targets.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPendingParent(item)}
                      className="press flex min-h-[52px] w-full items-center gap-3 rounded-2xl bg-[#f6f6f8] px-3 text-left text-[16px] font-semibold"
                    >
                      <CategoryMark category={item} size={32} />
                      {item.label}
                    </button>
                  ))}
                </div>
                <button type="button" className="mt-3 flex min-h-12 w-full items-center text-[15px] font-semibold text-[#8e8e93]" onClick={() => setPickingParent(false)}>
                  Zrušit
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
