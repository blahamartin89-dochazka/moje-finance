"use client";

import { useEffect, useState } from "react";
import { CategoryOrderBar, CategoryTileGrid, SubcategoryTileGrid } from "./category-tile-grid";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Sheet, SheetContent } from "./ui/sheet";
import { NewCategorySheet } from "./new-category-sheet";
import { asksForSubcategory, assignChoices, childCategories, isIncomeCategory, categoryTapSaves, paymentSheetMark, sheetCategoryToSave } from "@/lib/categories";
import { parseMoney, shortPlace } from "@/lib/format";
import { incomeDetailLabel, paymentRole, paymentRoleLabel } from "@/lib/select";
import {
  canSplitAmount,
  formatSplitMoney,
  originalSplitCategoryLabel,
  parseSplitAmount,
  splitAmountError,
  splitCategoryHeading,
  splitConfirmLabel,
  splitParts,
} from "@/lib/split-payment";
import { MoneyAmount } from "./money-amount";
import type { Category, Transaction } from "@/lib/types";

export function PaymentSheet({
  payment,
  categories,
  onClose,
  onSave,
  onDelete,
  onCreate,
  onAddCategories,
  onSplit,
  onReorder,
}: {
  payment: Transaction | null;
  categories: Category[];
  onClose: () => void;
  onSave: (id: string, patch: Partial<Pick<Transaction, "amount" | "merchant" | "account" | "note" | "category">>) => void;
  onDelete: (id: string) => void;
  onCreate: (category: Category, child: Category | undefined, paymentId: string) => void;
  onAddCategories: (categories: Category[]) => void;
  onSplit: (id: string, secondAmount: number, category: string, note: string | null) => void;
  onReorder: (orderedIds: string[]) => void;
}) {
  const [creating, setCreating] = useState(false);
  const [parentPick, setParentPick] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [merchant, setMerchant] = useState("");
  const [account, setAccount] = useState("");
  const [note, setNote] = useState("");
  const [amountText, setAmountText] = useState("");
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState("");
  const [splitting, setSplitting] = useState(false);
  const [secondText, setSecondText] = useState("");
  const [secondNote, setSecondNote] = useState("");
  const [secondCategory, setSecondCategory] = useState<string | null>(null);
  const [splitParentPick, setSplitParentPick] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);

  useEffect(() => {
    if (!payment) return;
    setMerchant(payment.merchant ?? "");
    setAccount(payment.account ?? "");
    setNote(payment.note ?? "");
    setAmountText(String(Math.round(payment.amount)));
    setArmed(false);
    setError("");
    setParentPick(null);
    setPendingId(null);
    setSplitting(false);
    setSecondText("");
    setSecondNote(payment.note ?? "");
    setSecondCategory(null);
    setSplitParentPick(null);
    setOrdering(false);
    // Only when another payment opens. A later edit of the same payment must not wipe the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment?.id]);

  const amount = parseMoney(amountText);
  const secondAmount = parseSplitAmount(secondText);
  const parts = payment && secondAmount != null ? splitParts(payment.amount, secondAmount) : null;
  const canSplit = Boolean(payment && canSplitAmount(payment.amount));
  const originalCategoryLabel = payment ? originalSplitCategoryLabel(categories, payment.category) : "Bez kategorie";
  const splitCategoryLabel = secondCategory ? originalSplitCategoryLabel(categories, secondCategory) : null;
  const remainderAmount = parts ? parts.first : payment && !secondText.trim() ? payment.amount : null;

  function save(explicit?: string | null): boolean {
    if (!payment) return false;
    if (amount == null || amount <= 0) {
      setError("Částka musí být větší než nula.");
      return false;
    }
    setError("");
    onSave(payment.id, {
      amount,
      merchant: merchant.trim() || null,
      account: account.trim() || null,
      note: note.trim() || null,
      category: sheetCategoryToSave(explicit, payment.category),
    });
    return true;
  }

  function beginSplit() {
    setSplitting(true);
    setError("");
    setSecondNote(note);
  }

  function confirmSplit() {
    if (!payment) return;
    const amountError = splitAmountError(payment.amount, secondAmount);
    if (amountError) {
      setError(amountError);
      return;
    }
    if (!secondCategory) {
      setError("Vyber kategorii pro oddělenou část.");
      return;
    }
    if (!parts) return;
    setError("");
    onSplit(payment.id, parts.second, secondCategory, secondNote.trim() || null);
    onClose();
  }

  function pickSplitCategory(categoryId: string) {
    if (asksForSubcategory(categories, categoryId)) {
      setSplitParentPick(categoryId);
      return;
    }
    setSecondCategory(categoryId);
    setError("");
  }

  return (
    <Sheet open={Boolean(payment)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={splitting ? "Rozdělit platbu" : shortPlace(payment?.merchant) || "Platba"}
        description={splitting ? "Oddělená část se stane novou platbou. Zbytek zůstane u původní." : "Uprav částku, kategorii nebo platbu smaž."}
        headerAction={
          payment && !splitting && canSplit ? (
            <button
              type="button"
              className="press mt-0.5 shrink-0 rounded-full bg-[#e8f1ff] px-3 py-1.5 text-[14px] font-semibold text-[#007AFF]"
              onClick={beginSplit}
            >
              Rozdělit
            </button>
          ) : undefined
        }
      >
        {payment && splitting && (
          <div className="space-y-3">
            <button type="button" className="press min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={() => { setSplitting(false); setError(""); setSplitParentPick(null); }}>
              ← Zpět k platbě
            </button>
            <p className="text-[15px] text-[#3a3a3c]">
              Celkem {formatSplitMoney(payment.amount, payment.currency)}
            </p>
            <div className="grid gap-2">
              <section className="rounded-2xl bg-[#f6f6f8] px-3 py-3">
                <p className="text-[13px] font-semibold text-[#8e8e93]">Původní platba (zbytek)</p>
                <p className="mt-1 text-[22px] font-bold tracking-tight text-[#1c1c1e]">
                  {remainderAmount != null ? formatSplitMoney(remainderAmount, payment.currency) : "—"}
                </p>
                <p className="mt-1 text-[14px] font-semibold text-[#1c1c1e]">{originalCategoryLabel}</p>
                {!payment.category && (
                  <p className="mt-1 text-[13px] text-[#3a3a3c]">Původní platba zůstává na zbytku.</p>
                )}
              </section>
              <section className="rounded-2xl bg-[#e8f1ff] px-3 py-3">
                <label className="block text-[13px] font-semibold text-[#007AFF]">
                  Oddělená část (nová platba)
                  <Input
                    aria-label="Částka oddělené části"
                    inputMode="decimal"
                    value={secondText}
                    onChange={(event) => {
                      setSecondText(event.target.value);
                      setError("");
                    }}
                    placeholder="např. 250"
                    className="mt-2 bg-white font-normal"
                  />
                </label>
                <p className="mt-1 text-[13px] text-[#3a3a3c]">Tuhle částku zařadíš do kategorie níže.</p>
              </section>
            </div>
            <Input
              aria-label="Poznámka oddělené části"
              value={secondNote}
              onChange={(event) => setSecondNote(event.target.value)}
              placeholder="Poznámka oddělené části"
            />
            {splitParentPick ? (
              <div>
                <button type="button" className="press mb-2 flex min-h-11 w-full items-center rounded-2xl bg-[#e8f1ff] px-3 text-[15px] font-semibold text-[#007AFF]" onClick={() => setSplitParentPick(null)}>
                  ← Všechny kategorie
                </button>
                <p className="mb-2 text-[16px] font-bold tracking-tight text-[#1c1c1e]">
                  {splitCategoryHeading(secondAmount, payment.currency)}
                </p>
                <CategoryOrderBar
                  editing={ordering}
                  canEdit={childCategories(categories, splitParentPick).length > 1}
                  onEdit={() => setOrdering(true)}
                  onDone={() => setOrdering(false)}
                />
                <SubcategoryTileGrid
                  categories={childCategories(categories, splitParentPick)}
                  editing={ordering}
                  selectedId={secondCategory}
                  onReorder={onReorder}
                  onPick={(categoryId) => {
                    setSecondCategory(categoryId);
                    setError("");
                  }}
                  extras={
                    <>
                      <button type="button" className={`press min-h-11 rounded-2xl px-3 text-[15px] font-semibold ${secondCategory === splitParentPick ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`} onClick={() => { if (ordering) return; setSecondCategory(splitParentPick); setError(""); }}>
                        Jen tuto kategorii
                      </button>
                      <button type="button" className="press min-h-11 rounded-2xl bg-[#f6f6f8] px-3 text-[15px] font-semibold text-[#007AFF]" onClick={() => { if (!ordering) setCreating(true); }}>
                        + Nová podkategorie
                      </button>
                    </>
                  }
                />
              </div>
            ) : (
              <div>
                <p className="mb-2 text-[16px] font-bold tracking-tight text-[#1c1c1e]">
                  {splitCategoryHeading(secondAmount, payment.currency)}
                </p>
                <CategoryOrderBar
                  editing={ordering}
                  canEdit={assignChoices(categories, payment.direction).length > 1}
                  onEdit={() => setOrdering(true)}
                  onDone={() => setOrdering(false)}
                />
                <CategoryTileGrid
                  categories={assignChoices(categories, payment.direction)}
                  columns={3}
                  size="compact"
                  editing={ordering}
                  selectedId={paymentSheetMark(categories, secondCategory).parentId}
                  caption={paymentSheetMark(categories, secondCategory).caption}
                  onReorder={onReorder}
                  onPick={pickSplitCategory}
                  footer={
                    <button type="button" onClick={() => { if (!ordering) setCreating(true); }} className="press flex min-h-11 flex-col items-center justify-center rounded-2xl bg-[#f6f6f8] px-2 py-2 text-[13px] font-semibold text-[#007AFF]">
                      + Nová kategorie
                    </button>
                  }
                />
              </div>
            )}
            {error && <p className="text-[14px] text-[#ff3b30]">{error}</p>}
            <Button type="button" className="w-full" onClick={confirmSplit}>
              {splitConfirmLabel(parts?.second ?? null, splitCategoryLabel, payment.currency)}
            </Button>
          </div>
        )}
        {payment && !splitting && (
          <div className="space-y-3">
            <MoneyAmount
              amount={amount ?? payment.amount}
              currency={payment.currency}
              bookedAt={payment.booked_at}
              refund={paymentRole(payment, categories) === "refund"}
              income={paymentRole(payment, categories) === "income" && isIncomeCategory(categories, payment.category)}
              large
            />
            {payment.direction === "in" && (
              <p className="text-[15px] font-semibold text-[#3a3a3c]">
                {paymentRoleLabel(paymentRole(payment, categories), null, { incomeDetail: incomeDetailLabel(payment, categories) })}
              </p>
            )}
            <Input aria-label="Částka" inputMode="decimal" value={amountText} onChange={(event) => setAmountText(event.target.value)} />
            <Input aria-label="Obchod" value={merchant} onChange={(event) => setMerchant(event.target.value)} placeholder="Obchod" />
            <Input aria-label="Účet" value={account} onChange={(event) => setAccount(event.target.value)} placeholder="Účet" />
            <Input aria-label="Poznámka" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Poznámka" />
            {parentPick ? (
              <div>
                <button type="button" className="press mb-2 flex min-h-11 w-full items-center rounded-2xl bg-[#e8f1ff] px-3 text-[15px] font-semibold text-[#007AFF]" onClick={() => setParentPick(null)}>
                  ← Všechny kategorie
                </button>
                <CategoryOrderBar
                  editing={ordering}
                  canEdit={childCategories(categories, parentPick).length > 1}
                  onEdit={() => setOrdering(true)}
                  onDone={() => setOrdering(false)}
                />
                <SubcategoryTileGrid
                  categories={childCategories(categories, parentPick)}
                  editing={ordering}
                  selectedId={pendingId ?? payment.category}
                  onReorder={onReorder}
                  onPick={(categoryId) => {
                    setPendingId(categoryId);
                    if (save(categoryId)) onClose();
                  }}
                  extras={
                    <>
                      <button type="button" className={`press min-h-11 rounded-2xl px-3 text-[15px] font-semibold ${payment.category === parentPick || pendingId === parentPick ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`} onClick={() => { if (ordering) return; setPendingId(parentPick); if (save(parentPick)) onClose(); }}>
                        Jen tuto kategorii
                      </button>
                      <button type="button" className="press min-h-11 rounded-2xl bg-[#f6f6f8] px-3 text-[15px] font-semibold text-[#007AFF]" onClick={() => { if (!ordering) setCreating(true); }}>
                        + Nová podkategorie
                      </button>
                    </>
                  }
                />
              </div>
            ) : (
            <div className="pt-1">
              <CategoryOrderBar
                editing={ordering}
                canEdit={assignChoices(categories, payment.direction).length > 1}
                onEdit={() => setOrdering(true)}
                onDone={() => setOrdering(false)}
              />
              <CategoryTileGrid
                categories={assignChoices(categories, payment.direction)}
                columns={3}
                size="compact"
                editing={ordering}
                selectedId={paymentSheetMark(categories, payment.category).parentId}
                caption={paymentSheetMark(categories, payment.category).caption}
                onReorder={onReorder}
                onPick={(categoryId) => {
                  if (!categoryTapSaves(asksForSubcategory(categories, categoryId))) {
                    setParentPick(categoryId);
                    return;
                  }
                  if (save(categoryId)) onClose();
                }}
                footer={
                  <button type="button" onClick={() => { if (!ordering) setCreating(true); }} className="press flex min-h-11 flex-col items-center justify-center rounded-2xl bg-[#f6f6f8] px-2 py-2 text-[13px] font-semibold text-[#007AFF]">
                    + Nová kategorie
                  </button>
                }
              />
            </div>
            )}
            {error && <p className="text-[14px] text-[#ff3b30]">{error}</p>}
            <Button type="button" className="w-full" onClick={() => { if (save()) onClose(); }}>
              Uložit
            </Button>
            <Button
              type="button"
              variant={armed ? "destructive" : "secondary"}
              className="w-full"
              onClick={() => {
                if (!armed) {
                  setArmed(true);
                  return;
                }
                onDelete(payment.id);
                onClose();
              }}
            >
              {armed ? "Opravdu smazat" : "Smazat platbu"}
            </Button>
          </div>
        )}
        {creating && (
          <NewCategorySheet
            existing={categories}
            parent={(splitting ? splitParentPick : parentPick) ? categories.find((item) => item.id === (splitting ? splitParentPick : parentPick)) : undefined}
            onClose={() => setCreating(false)}
            onSave={(category, child) => {
              if (!payment) return;
              if (splitting) {
                onAddCategories(child ? [category, child] : [category]);
                setSecondCategory(child?.id ?? category.id);
                setCreating(false);
                setSplitParentPick(null);
                return;
              }
              onCreate(category, child, payment.id);
              setCreating(false);
              onClose();
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
