"use client";

import { formatKc } from "@/lib/format";

export type DonutSlice = {
  id: string;
  label: string;
  value: number;
  color: string;
};

export function DonutChart({
  slices,
  total,
  caption = "měsíční útrata",
}: {
  slices: DonutSlice[];
  total: number;
  caption?: string;
}) {
  const size = 220;
  const stroke = 22;
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const visible = slices.filter((slice) => slice.value > 0);
  let offset = 0;

  return (
    <div className="relative mx-auto" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="block">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#E7E7ED" strokeWidth={stroke} />
        {total > 0 &&
          visible.map((slice) => {
            const length = (slice.value / total) * circ;
            const dash = `${length} ${circ - length}`;
            const node = (
              <circle
                key={slice.id}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={stroke}
                strokeDasharray={dash}
                strokeDashoffset={-offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
            offset += length;
            return node;
          })}
      </svg>
      <div className="absolute inset-0 grid place-items-center px-10 text-center">
        <div>
          <p className="text-[22px] leading-none font-bold tracking-[-0.03em] tabular-nums">{formatKc(total)}</p>
          <p className="mt-1 text-[12px] text-[#8e8e93]">{caption}</p>
        </div>
      </div>
    </div>
  );
}
