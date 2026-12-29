"use client";

import { formatKc } from "@/lib/format";

export function PayOverviewCard({
  monthly,
  yearly,
  pending,
  onOpen,
}: {
  monthly: number | null;
  yearly: number | null;
  pending?: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-testid="pay-overview-card"
      onClick={onOpen}
      className="press surface mt-3 flex min-h-[72px] w-full items-center justify-between gap-3 px-4 py-4 text-left"
    >
      <span>
        <span className="block text-[15px] font-semibold text-[#8e8e93]">Co platím</span>
        <span className="mt-1 block text-[20px] font-bold tabular-nums">
          {pending || monthly == null ? "…" : formatKc(monthly)}
          <span className="ml-1 text-[13px] font-semibold text-[#8e8e93]">měsíčně</span>
        </span>
        {yearly != null && !pending && (
          <span className="mt-0.5 block text-[13px] text-[#8e8e93] tabular-nums">{formatKc(yearly)} za rok</span>
        )}
      </span>
      <span className="text-[22px] text-[#c7c7cc]" aria-hidden>
        ›
      </span>
    </button>
  );
}
