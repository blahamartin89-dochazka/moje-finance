"use client";

import { formatCrown, formatKc, formatOriginal } from "@/lib/format";
import { crownQuote } from "@/lib/fx";
import { useFx } from "./fx-provider";

export function MoneyAmount({
  amount,
  currency,
  bookedAt,
  refund = false,
  income = false,
  large = false,
  direction,
  transfer = false,
}: {
  amount: number;
  currency: string | null;
  bookedAt: string;
  refund?: boolean;
  income?: boolean;
  large?: boolean;
  direction?: "in" | "out";
  transfer?: boolean;
}) {
  const quote = crownQuote(amount, currency, bookedAt, useFx());
  const size = large ? "text-[44px] leading-none font-bold tracking-[-0.035em]" : "text-[16px] font-semibold";
  const incoming = direction ? direction === "in" : refund || income;
  const tone = transfer ? "text-[#8e8e93]" : incoming ? "text-[#34C759]" : "";
  const prefix = direction ? (direction === "in" ? "+" : "−") : refund ? "−" : income ? "+" : "";
  if (quote.status === "czk") {
    return <span className={`tabular-nums ${size} ${tone}`}>{prefix}{formatKc(amount)}</span>;
  }
  if (quote.status === "converted") {
    return (
        <span className={`block ${large ? "text-center" : "text-right"}`}>
        <span className={`block tabular-nums ${size} ${tone}`}>{prefix}≈ {formatKc(quote.czk)}</span>
        <span className="block text-[12px] font-normal text-[#8e8e93]">{formatOriginal(amount, currency)}</span>
      </span>
    );
  }
  return (
    <span className={`block ${large ? "text-center" : "text-right"}`}>
      <span className={`block tabular-nums ${size}`}>{formatOriginal(amount, currency)}</span>
      <span className="block text-[12px] font-normal text-[#8e8e93]">{quote.status === "loading" ? "kurz se načítá" : "neznámá měna"}</span>
    </span>
  );
}

export function CrownTotal({ value, approx, pending }: { value: number; approx?: boolean; pending?: boolean }) {
  return (
    <span className="block text-right">
      <span className="tabular-nums">{formatCrown(value, Boolean(approx))}</span>
      {pending ? <span className="block text-[12px] font-normal text-[#8e8e93]">kurz se načítá</span> : null}
    </span>
  );
}
