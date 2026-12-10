"use client";

import { formatCrown, formatKc, formatOriginal } from "@/lib/format";
import { crownQuote } from "@/lib/fx";
import { useFx } from "./fx-provider";

export function MoneyAmount({
  amount,
  currency,
  bookedAt,
  refund = false,
  large = false,
}: {
  amount: number;
  currency: string | null;
  bookedAt: string;
  refund?: boolean;
  large?: boolean;
}) {
  const quote = crownQuote(amount, currency, bookedAt, useFx());
  const size = large ? "text-[44px] leading-none font-bold tracking-[-0.035em]" : "text-[16px] font-semibold";
  if (quote.status === "czk") {
    return <span className={`tabular-nums ${size} ${refund ? "text-[#34C759]" : ""}`}>{refund ? `−${formatKc(amount)}` : formatKc(amount)}</span>;
  }
  if (quote.status === "converted") {
    return (
        <span className={`block ${large ? "text-center" : "text-right"}`}>
        <span className={`block tabular-nums ${size} ${refund ? "text-[#34C759]" : ""}`}>{refund ? "−" : ""}≈ {formatKc(quote.czk)}</span>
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
