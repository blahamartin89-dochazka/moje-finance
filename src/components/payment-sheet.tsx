"use client";

import { useEffect, useState } from "react";
import { CategoryMark } from "./category-mark";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Sheet, SheetContent } from "./ui/sheet";
import { NewCategorySheet } from "./new-category-sheet";
import { asksForSubcategory, assignChoices, childCategories, isIncomeCategory, mainCategoryClosesSheet, paymentSheetMark, sheetCategoryToSave } from "@/lib/categories";
import { parseMoney, shortPlace } from "@/lib/format";
import { incomeDetailLabel, paymentRole, paymentRoleLabel } from "@/lib/select";
import { MoneyAmount } from "./money-amount";
import type { Category, Transaction } from "@/lib/types";

export function PaymentSheet({
  payment,
  categories,
  onClose,
  onSave,
  onDelete,
  onCreate,
}: {
  payment: Transaction | null;
  categories: Category[];
  onClose: () => void;
  onSave: (id: string, patch: Partial<Pick<Transaction, "amount" | "merchant" | "account" | "note" | "category">>) => void;
  onDelete: (id: string) => void;
  onCreate: (category: Category, child: Category | undefined, paymentId: string) => void;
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
    // Only when another payment opens. A later edit of the same payment must not wipe the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payment?.id]);

  const amount = parseMoney(amountText);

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
      category: sheetCategoryToSave(explicit, parentPick, pendingId ?? payment.category),
    });
    return true;
  }

  return (
    <Sheet open={Boolean(payment)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={shortPlace(payment?.merchant) || "Platba"}
        description="Uprav částku, kategorii nebo platbu smaž."
      >
        {payment && (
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
                <div className="grid grid-cols-2 gap-2">
                  {childCategories(categories, parentPick).map((category) => (
                    <button key={category.id} type="button" className={`press min-h-11 rounded-2xl px-3 text-[15px] font-semibold ${payment.category === category.id || pendingId === category.id ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`} onClick={() => { setPendingId(category.id); if (save(category.id)) onClose(); }}>
                      {category.label}
                    </button>
                  ))}
                  <button type="button" className={`press min-h-11 rounded-2xl px-3 text-[15px] font-semibold ${payment.category === parentPick || pendingId === parentPick ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`} onClick={() => { setPendingId(parentPick); if (save(parentPick)) onClose(); }}>
                    Bez podkategorie
                  </button>
                  <button type="button" className="press min-h-11 rounded-2xl bg-[#f6f6f8] px-3 text-[15px] font-semibold text-[#007AFF]" onClick={() => setCreating(true)}>
                    + Nová podkategorie
                  </button>
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-3 gap-2 pt-1">
              {assignChoices(categories, payment.direction).map((category) => {
                const mark = paymentSheetMark(categories, payment.category);
                const active = category.id === mark.parentId;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      const hasChildren = asksForSubcategory(categories, category.id);
                      setPendingId(category.id);
                      if (hasChildren) setParentPick(category.id);
                      if (save(category.id) && mainCategoryClosesSheet(hasChildren)) onClose();
                    }}
                    className={`press flex min-h-11 flex-col items-center gap-1 rounded-2xl px-2 py-2 ${active ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`}
                  >
                    <CategoryMark category={category} size={32} />
                    <span className="text-[12px] font-semibold text-[#1c1c1e]">{category.label}</span>
                    {active && mark.caption ? <span className="text-center text-[11px] font-medium text-[#3a3a3c]">{mark.caption}</span> : null}
                  </button>
                );
              })}
              <button type="button" onClick={() => setCreating(true)} className="press flex min-h-11 flex-col items-center justify-center rounded-2xl bg-[#f6f6f8] px-2 py-2 text-[13px] font-semibold text-[#007AFF]">
                + Nová kategorie
              </button>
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
            parent={parentPick ? categories.find((item) => item.id === parentPick) : undefined}
            onClose={() => setCreating(false)}
            onSave={(category, child) => {
              if (!payment) return;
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
