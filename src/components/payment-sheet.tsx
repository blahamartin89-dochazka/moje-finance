"use client";

import { useEffect, useState } from "react";
import { CategoryMark } from "./category-mark";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Sheet, SheetContent } from "./ui/sheet";
import { NewCategorySheet } from "./new-category-sheet";
import { offeredCategories } from "@/lib/categories";
import { formatMoney, parseMoney, shortPlace } from "@/lib/format";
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
  onCreate: (category: Category) => void;
}) {
  const [creating, setCreating] = useState(false);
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
  }, [payment]);

  const amount = parseMoney(amountText);

  function save(extra: { category?: string | null } = {}): boolean {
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
      ...extra,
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
            <p className="text-[28px] font-bold tracking-tight tabular-nums">{formatMoney(amount ?? payment.amount, payment.currency)}</p>
            <Input aria-label="Částka" inputMode="decimal" value={amountText} onChange={(event) => setAmountText(event.target.value)} />
            <Input aria-label="Obchod" value={merchant} onChange={(event) => setMerchant(event.target.value)} placeholder="Obchod" />
            <Input aria-label="Účet" value={account} onChange={(event) => setAccount(event.target.value)} placeholder="Účet" />
            <Input aria-label="Poznámka" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Poznámka" />
            <div className="grid grid-cols-3 gap-2 pt-1">
              {offeredCategories(categories).map((category) => {
                const active = payment.category === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      if (save({ category: category.id })) onClose();
                    }}
                    className={`press flex flex-col items-center gap-1 rounded-2xl px-2 py-2 ${active ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`}
                  >
                    <CategoryMark category={category} size={32} />
                    <span className="text-[12px] font-semibold text-[#1c1c1e]">{category.label}</span>
                  </button>
                );
              })}
              <button type="button" onClick={() => setCreating(true)} className="press flex min-h-11 flex-col items-center justify-center rounded-2xl bg-[#f6f6f8] px-2 py-2 text-[13px] font-semibold text-[#007AFF]">
                + Nová kategorie
              </button>
            </div>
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
            onClose={() => setCreating(false)}
            onSave={(category) => {
              onCreate(category);
              setCreating(false);
              onClose();
            }}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
