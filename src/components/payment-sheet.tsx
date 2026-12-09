"use client";

import { useEffect, useState } from "react";
import { CategoryMark } from "./category-mark";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Sheet, SheetContent } from "./ui/sheet";
import { formatKc, parseMoney, shortPlace } from "@/lib/format";
import type { Category, Transaction } from "@/lib/types";

export function PaymentSheet({
  payment,
  categories,
  onClose,
  onSave,
  onDelete,
}: {
  payment: Transaction | null;
  categories: Category[];
  onClose: () => void;
  onSave: (id: string, patch: Partial<Pick<Transaction, "amount" | "merchant" | "account" | "note" | "category">>) => void;
  onDelete: (id: string) => void;
}) {
  const [merchant, setMerchant] = useState("");
  const [account, setAccount] = useState("");
  const [note, setNote] = useState("");
  const [amountText, setAmountText] = useState("");
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!payment) return;
    setMerchant(payment.merchant ?? "");
    setAccount(payment.account ?? "");
    setNote(payment.note ?? "");
    setAmountText(String(Math.round(payment.amount)));
    setArmed(false);
  }, [payment]);

  const amount = parseMoney(amountText);

  function save(extra: { category?: string | null } = {}) {
    if (!payment || amount == null || amount <= 0) return;
    onSave(payment.id, {
      amount,
      merchant: merchant.trim() || null,
      account: account.trim() || null,
      note: note.trim() || null,
      ...extra,
    });
  }

  return (
    <Sheet open={Boolean(payment)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={shortPlace(payment?.merchant) || "Platba"}
        description="Uprav částku, kategorii nebo platbu smaž."
      >
        {payment && (
          <div className="space-y-3">
            <p className="text-[28px] font-bold tracking-tight tabular-nums">{amount != null ? formatKc(amount) : formatKc(payment.amount)}</p>
            <Input aria-label="Částka" inputMode="decimal" value={amountText} onChange={(event) => setAmountText(event.target.value)} />
            <Input aria-label="Obchod" value={merchant} onChange={(event) => setMerchant(event.target.value)} placeholder="Obchod" />
            <Input aria-label="Účet" value={account} onChange={(event) => setAccount(event.target.value)} placeholder="Účet" />
            <Input aria-label="Poznámka" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Poznámka" />
            <div className="grid grid-cols-3 gap-2 pt-1">
              {categories.map((category) => {
                const active = payment.category === category.id;
                return (
                  <button
                    key={category.id}
                    type="button"
                    onClick={() => {
                      save({ category: category.id });
                      onClose();
                    }}
                    className={`press flex flex-col items-center gap-1 rounded-2xl px-2 py-2 ${active ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : "bg-[#f6f6f8]"}`}
                  >
                    <CategoryMark category={category} size={32} />
                    <span className="text-[12px] font-semibold text-[#1c1c1e]">{category.label}</span>
                  </button>
                );
              })}
            </div>
            <Button type="button" className="w-full" onClick={() => { save(); onClose(); }}>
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
      </SheetContent>
    </Sheet>
  );
}
