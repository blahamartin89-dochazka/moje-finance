"use client";

import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { CategoryOrderBar, CategoryTileGrid, SubcategoryTileGrid } from "./category-tile-grid";
import { NewCategorySheet } from "./new-category-sheet";
import { asksForSubcategory, assignChoices, childCategories } from "@/lib/categories";
import { SampleBadge } from "./overview-screen";
import { formatAssignWhen, formatMoney, parseMoney, shortPlace } from "@/lib/format";
import { MoneyAmount } from "./money-amount";
import { paymentRole, paymentRoleLabel, unassignedPayments } from "@/lib/select";
import type { AppState, Category, Transaction } from "@/lib/types";

export function AssignScreen({
  state,
  now,
  onAssign,
  onSplit,
  onAdd,
  onEdit,
  onUndo,
  onCreate,
  onReorder,
  onDone,
}: {
  state: AppState;
  now: Date;
  onAssign: (id: string, categoryId: string) => void;
  onSplit: (id: string, part1: number, category1: string, category2: string) => void;
  onAdd: (amount: number, categoryId: string) => void;
  onEdit: (id: string) => void;
  onUndo: (id: string) => void;
  onCreate: (category: Category, child: Category | undefined, paymentId: string | null) => void;
  onReorder: (orderedIds: string[]) => void;
  onDone?: () => void;
}) {
  const [creating, setCreating] = useState(false);
  const [creatingFor, setCreatingFor] = useState<string | null>(null);
  const [parentPick, setParentPick] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const waiting = unassignedPayments(state.transactions);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [undos, setUndos] = useState<string[]>([]);
  const queue = waiting.filter((payment) => !skipped.includes(payment.id));
  const current = queue[0] ?? null;
  const [mode, setMode] = useState<"queue" | "split" | "add">("queue");
  const [step, setStep] = useState<1 | 2>(1);
  const [part, setPart] = useState(0);
  const [partText, setPartText] = useState("");
  const [firstCat, setFirstCat] = useState<string | null>(null);
  const [cash, setCash] = useState(0);
  const [cashText, setCashText] = useState("");

  useEffect(() => {
    setMode("queue");
    setStep(1);
    setParentPick(null);
    setOrdering(false);
  }, [current?.id]);

  function beginSplit() {
    setPart(0);
    setPartText("");
    setFirstCat(null);
    setStep(1);
    setOrdering(false);
    setMode("split");
  }

  function beginAdd() {
    setCash(0);
    setCashText("");
    setOrdering(false);
    setMode("add");
  }

  return (
    <div className="px-5 pt-[max(14px,env(safe-area-inset-top))] pb-8">
      <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e]">Přiřadit</h1>
        <div className="flex items-center gap-2">
          {onDone && (
            <button
              type="button"
              aria-label="Zavřít"
              onClick={onDone}
              className="press grid h-11 w-11 place-items-center rounded-full bg-white text-[#1c1c1e] shadow-[0_1px_2px_rgba(16,24,40,0.06),0_6px_16px_rgba(16,24,40,0.06)]"
            >
              <X size={22} />
            </button>
          )}
          <button
            type="button"
            aria-label="Přidat hotovost"
            onClick={beginAdd}
            className="press flex h-11 items-center gap-1 rounded-full bg-white px-3 text-[#1c1c1e] shadow-[0_1px_2px_rgba(16,24,40,0.06),0_6px_16px_rgba(16,24,40,0.06)]"
          >
            <Plus size={20} />
            <span className="text-[15px] font-semibold">Hotovost</span>
          </button>
          {state.demo && <SampleBadge />}
        </div>
      </header>

      {mode === "add" && (
        <AddCash
          categories={assignChoices(state.settings.categories, "out")}
          text={cashText}
          amount={cash}
          ordering={ordering}
          onOrdering={setOrdering}
          onReorder={onReorder}
          onText={(value) => {
            setCashText(value);
            const parsed = parseMoney(value);
            if (parsed != null) setCash(parsed);
          }}
          onPick={(categoryId) => {
            if (cash > 0) {
              onAdd(cash, categoryId);
              setMode("queue");
            }
          }}
          onBack={() => {
            setOrdering(false);
            setMode("queue");
          }}
        />
      )}

      {mode === "split" && current && (
        <SplitPayment
          payment={current}
          categories={assignChoices(state.settings.categories, current.direction)}
          step={step}
          part={part}
          partText={partText}
          ordering={ordering}
          onOrdering={setOrdering}
          onReorder={onReorder}
          onText={(value) => {
            setPartText(value);
            const parsed = parseMoney(value);
            if (parsed != null) setPart(parsed);
          }}
          onPick={(categoryId) => {
            const rest = Math.round(current.amount - part);
            if (!(part >= 1) || rest < 1) return;
            if (step === 1) {
              setFirstCat(categoryId);
              setStep(2);
              return;
            }
            if (firstCat) onSplit(current.id, part, firstCat, categoryId);
          }}
          onBack={() => {
            setOrdering(false);
            if (step === 2) setStep(1);
            else setMode("queue");
          }}
        />
      )}

      {mode === "queue" && current && (
        <div key={current.id} className="card-in">
          <PaymentHero payment={current} now={now} categories={state.settings.categories} />
          {parentPick && state.settings.categories.find((item) => item.id === parentPick) ? (
            <SubcategoryStep
              parent={state.settings.categories.find((item) => item.id === parentPick)!}
              items={childCategories(state.settings.categories, parentPick)}
              ordering={ordering}
              onOrdering={setOrdering}
              onReorder={onReorder}
              onBack={() => {
                setOrdering(false);
                setParentPick(null);
              }}
              onPick={(categoryId) => {
                setUndos((items) => [...items, current.id]);
                onAssign(current.id, categoryId);
                setParentPick(null);
              }}
              onNew={() => {
                setCreatingFor(current.id);
                setCreating(true);
              }}
            />
          ) : (
            <>
          <p className="mt-5 mb-3 text-center text-[17px] font-medium text-[#6d6d72]">Kam to patří?</p>
          <CategoryOrderBar
            editing={ordering}
            canEdit={assignChoices(state.settings.categories, current.direction).length > 1}
            onEdit={() => setOrdering(true)}
            onDone={() => setOrdering(false)}
          />
          <CategoryTileGrid
            categories={assignChoices(state.settings.categories, current.direction)}
            editing={ordering}
            onReorder={onReorder}
            onPick={(categoryId) => {
              if (asksForSubcategory(state.settings.categories, categoryId)) {
                setParentPick(categoryId);
                return;
              }
              setUndos((items) => [...items, current.id]);
              onAssign(current.id, categoryId);
            }}
            footer={
              <button type="button" onClick={() => {
                setCreatingFor(current.id);
                setCreating(true);
              }} className="press surface flex min-h-[118px] flex-col items-center justify-center gap-2 px-3 py-4">
                <span className="text-[28px] leading-none font-semibold text-[#007AFF]">+</span>
                <span className="text-center text-[15px] font-semibold text-[#007AFF]">Nová kategorie</span>
              </button>
            }
          />
            </>
          )}
          <div className="mt-4 flex items-center justify-center gap-6">
            <button type="button" className="min-h-11 px-2 text-[15px] font-semibold text-[#8e8e93]" onClick={() => setSkipped((items) => [...items, current.id])}>
              Přeskočit
            </button>
            <button
              type="button"
              className="min-h-11 px-2 text-[15px] font-semibold text-[#007AFF] disabled:opacity-40"
              disabled={undos.length === 0}
              onClick={() => {
                const id = undos[undos.length - 1];
                setUndos((items) => items.slice(0, -1));
                if (id) onUndo(id);
              }}
            >
              Vrátit
            </button>
            {current.amount >= 2 && (
              <button type="button" className="min-h-11 px-2 text-[15px] font-semibold text-[#007AFF]" onClick={() => beginSplit()}>
                Rozdělit
              </button>
            )}
            <button type="button" className="text-[15px] font-semibold text-[#8e8e93]" onClick={() => onEdit(current.id)}>
              Upravit
            </button>
          </div>
        </div>
      )}

      {creating && (
        <NewCategorySheet
          existing={state.settings.categories}
          parent={parentPick ? state.settings.categories.find((item) => item.id === parentPick) : undefined}
          onClose={() => setCreating(false)}
          onSave={(category, child) => {
            onCreate(category, child, creatingFor ?? current?.id ?? null);
            setCreating(false);
            setCreatingFor(null);
            setParentPick(null);
          }}
        />
      )}

      {mode === "queue" && !current && (
        <div className="mt-16 flex flex-col items-center text-center">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-[#e8f8ee] text-[#34c759] text-[28px] font-bold">
            ✓
          </span>
          <h2 className="mt-4 text-[22px] font-bold text-[#1c1c1e]">Všechno přiřazeno</h2>
          <p className="mt-1 text-[15px] text-[#8e8e93]">Žádná platba nečeká.</p>
        </div>
      )}
    </div>
  );
}

function PaymentHero({ payment, now, categories }: { payment: Transaction; now: Date; categories: Category[] }) {
  const who = shortPlace(payment.merchant) || payment.account || "Platba";
  const role = paymentRole(payment, categories);
  const via = payment.card_last4 ? "debetka" : payment.account === "Hotovost" ? "hotovost" : "účet";
  return (
    <section className="surface px-5 py-6 text-center">
      <p className="text-[15px] font-semibold text-[#007AFF]">{role === "transfer" ? "Převod" : role === "income" ? "Příjem" : "Nová platba"}</p>
      <div data-testid="assign-amount" className="mt-2 text-[#1c1c1e]">
        <MoneyAmount amount={payment.amount} currency={payment.currency} bookedAt={payment.booked_at} refund={role === "refund"} large />
      </div>
      <p className="mt-3 text-[15px] text-[#8e8e93]">
        {who} · {paymentRoleLabel(role)} · {via} · {formatAssignWhen(payment.booked_at, now)}
      </p>
    </section>
  );
}

function SubcategoryStep({
  parent,
  items,
  ordering,
  onOrdering,
  onReorder,
  onBack,
  onPick,
  onNew,
}: {
  parent: Category;
  items: Category[];
  ordering: boolean;
  onOrdering: (value: boolean) => void;
  onReorder: (orderedIds: string[]) => void;
  onBack: () => void;
  onPick: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <div>
      <button type="button" className="min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={onBack}>
        Zpět
      </button>
      <p className="mt-2 mb-3 text-center text-[17px] font-medium text-[#6d6d72]">Podkategorie · {parent.label}</p>
      <CategoryOrderBar editing={ordering} canEdit={items.length > 1} onEdit={() => onOrdering(true)} onDone={() => onOrdering(false)} />
      <SubcategoryTileGrid
        categories={items}
        editing={ordering}
        onReorder={onReorder}
        onPick={onPick}
        extras={
          <>
            <button
              type="button"
              onClick={() => {
                if (!ordering) onPick(parent.id);
              }}
              className="press surface flex min-h-[88px] items-center justify-center px-3 text-center text-[16px] font-semibold"
            >
              Jen tuto kategorii
            </button>
            <button
              type="button"
              onClick={() => {
                if (!ordering) onNew();
              }}
              className="press surface flex min-h-[88px] items-center justify-center px-3 text-center text-[16px] font-semibold text-[#007AFF]"
            >
              + Nová podkategorie
            </button>
          </>
        }
      />
    </div>
  );
}

function AddCash({
  categories,
  text,
  amount,
  ordering,
  onOrdering,
  onReorder,
  onText,
  onPick,
  onBack,
}: {
  categories: Category[];
  text: string;
  amount: number;
  ordering: boolean;
  onOrdering: (value: boolean) => void;
  onReorder: (orderedIds: string[]) => void;
  onText: (value: string) => void;
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  return (
    <div>
      <button type="button" className="mb-3 text-[15px] font-semibold text-[#007AFF]" onClick={onBack}>
        Zpět
      </button>
      <section className="surface px-5 py-5 text-center">
        <p className="text-[15px] font-semibold text-[#007AFF]">Hotovost</p>
        <input
          aria-label="Částka hotovosti"
          inputMode="decimal"
          value={text}
          placeholder="0"
          onChange={(event) => onText(event.target.value)}
          className="mt-2 w-full bg-transparent text-center text-[44px] leading-none font-bold tracking-[-0.035em] text-[#1c1c1e] outline-none placeholder:text-[#d1d1d6]"
        />
        <p className="mt-2 text-[15px] text-[#8e8e93]">Kč</p>
      </section>
      <p className="mt-5 mb-3 text-center text-[17px] font-medium text-[#6d6d72]">Kam to patří?</p>
      <CategoryOrderBar editing={ordering} canEdit={categories.length > 1} onEdit={() => onOrdering(true)} onDone={() => onOrdering(false)} />
      <CategoryTileGrid categories={categories} disabled={!(amount > 0)} editing={ordering} onReorder={onReorder} onPick={onPick} />
      {!(amount > 0) && <p className="mt-3 text-center text-[13px] text-[#8e8e93]">Nejdřív napiš částku.</p>}
    </div>
  );
}

function SplitPayment({
  payment,
  categories,
  step,
  part,
  partText,
  ordering,
  onOrdering,
  onReorder,
  onText,
  onPick,
  onBack,
}: {
  payment: Transaction;
  categories: Category[];
  step: 1 | 2;
  part: number;
  partText: string;
  ordering: boolean;
  onOrdering: (value: boolean) => void;
  onReorder: (orderedIds: string[]) => void;
  onText: (value: string) => void;
  onPick: (id: string) => void;
  onBack: () => void;
}) {
  const rest = Math.round(payment.amount - part);
  const valid = part >= 1 && rest >= 1;
  return (
    <div>
      <button type="button" className="mb-3 text-[15px] font-semibold text-[#007AFF]" onClick={onBack}>
        Zpět
      </button>
      <section className="surface px-5 py-5 text-center">
        <p className="text-[15px] font-semibold text-[#007AFF]">Rozdělit {formatMoney(payment.amount, payment.currency)}</p>
        {step === 1 ? (
          <>
            <input
              aria-label="První část"
              inputMode="decimal"
              value={partText}
              onChange={(event) => onText(event.target.value)}
              className="mt-2 w-full bg-transparent text-center text-[40px] leading-none font-bold tracking-[-0.03em] text-[#1c1c1e] outline-none"
            />
            <p className="mt-2 text-[15px] text-[#8e8e93]">
              {valid ? `zbytek ${formatMoney(rest, payment.currency)}` : "Obě části musí být aspoň 1."}
            </p>
          </>
        ) : (
          <p className="mt-2 text-[28px] font-bold tracking-tight text-[#1c1c1e]">zbytek {formatMoney(rest, payment.currency)}</p>
        )}
      </section>
      <p className="mt-5 mb-3 text-center text-[17px] font-medium text-[#6d6d72]">
        {step === 1 ? "Kam patří první část?" : "Kam patří zbytek?"}
      </p>
      <CategoryOrderBar editing={ordering} canEdit={categories.length > 1} onEdit={() => onOrdering(true)} onDone={() => onOrdering(false)} />
      <CategoryTileGrid categories={categories} disabled={!valid} editing={ordering} onReorder={onReorder} onPick={onPick} />
    </div>
  );
}
