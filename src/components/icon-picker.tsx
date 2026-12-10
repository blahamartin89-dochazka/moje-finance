"use client";

import { CategoryMark } from "./category-mark";
import { ICON_GROUPS } from "@/lib/categories";
import type { Category, CategoryIcon } from "@/lib/types";

export function IconPicker({
  icon,
  color,
  tint,
  onIcon,
}: {
  icon: CategoryIcon;
  color: string;
  tint: string;
  onIcon: (icon: CategoryIcon) => void;
}) {
  const preview: Category = { id: "nahled", label: "", icon, color, tint };
  return (
    <div className="mt-2 max-h-72 overflow-y-auto rounded-2xl bg-white p-2">
      {ICON_GROUPS.map((group) => (
        <div key={group.title} className="mb-3 last:mb-0">
          <p className="px-1 pb-1 text-[12px] font-semibold text-[#8e8e93]">{group.title}</p>
          <div className="grid grid-cols-5 gap-2">
            {group.icons.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-label={item.label}
                aria-pressed={icon === item.id}
                onClick={() => onIcon(item.id)}
                className={`grid h-11 place-items-center rounded-2xl ${icon === item.id ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : ""}`}
              >
                <CategoryMark category={{ ...preview, icon: item.id }} size={32} />
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
