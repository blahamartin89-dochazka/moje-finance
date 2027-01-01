"use client";

import { useState } from "react";
import { useHoldUpdate } from "./update-busy";
import { CategoryMark } from "./category-mark";
import { IconPicker } from "./icon-picker";
import { Button } from "./ui/button";
import { CATEGORY_COLORS, categoryId, newCategoryWithOptionalChild } from "@/lib/categories";
import type { Category, CategoryIcon } from "@/lib/types";

export function NewCategorySheet({
  existing,
  parent,
  onClose,
  onSave,
}: {
  existing: Category[];
  parent?: Category;
  onClose: () => void;
  onSave: (category: Category, child?: Category) => void;
}) {
  useHoldUpdate("nova-kategorie");
  const [name, setName] = useState("");
  const [childName, setChildName] = useState("");
  const [icon, setIcon] = useState<CategoryIcon>(parent?.icon ?? "gift");
  const inherited = CATEGORY_COLORS.findIndex((item) => item.color === parent?.color);
  const [colorIndex, setColorIndex] = useState(inherited >= 0 ? inherited : 0);
  const [error, setError] = useState("");
  const palette = CATEGORY_COLORS[colorIndex] ?? CATEGORY_COLORS[0];
  const draft: Category = { id: "nova", label: name.trim() || "Nová", icon, color: palette.color, tint: palette.tint };

  function save() {
    const label = name.trim();
    if (!label) {
      setError("Napiš název.");
      return;
    }
    if (parent) {
      onSave({ ...draft, id: categoryId(label, existing), label, parent_id: parent.id });
      return;
    }
    const pair = newCategoryWithOptionalChild(existing, { label, icon, color: palette.color, tint: palette.tint }, childName);
    onSave(pair.parent, pair.child);
  }

  return (
    <div className="absolute inset-0 z-40 overflow-y-auto bg-[#f2f2f7] px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
      <div className="flex items-center justify-between">
        <button type="button" className="min-h-11 text-[15px] font-semibold text-[#007AFF]" onClick={onClose}>
          Zrušit
        </button>
        <button type="button" aria-label="Zavřít" className="grid h-11 w-11 place-items-center rounded-full bg-white text-[22px] leading-none" onClick={onClose}>
          ×
        </button>
      </div>
      <h1 className="mt-2 text-[28px] font-bold tracking-[-0.03em]">{parent ? "Nová podkategorie" : "Nová kategorie"}</h1>
      {parent && <p className="mt-1 text-[14px] text-[#8e8e93]">Patří pod {parent.label}. Ikona a barva jsou z ní.</p>}
      <label className="mt-4 block text-[13px] font-semibold text-[#8e8e93]">
        Název
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Název kategorie"
          placeholder="Například Vánoce"
          className="mt-1 h-11 w-full rounded-xl bg-white px-3 text-base font-normal text-[#1c1c1e] outline-none ring-[#007AFF] focus-visible:ring-2"
        />
      </label>
      {!parent && (
        <label className="mt-4 block text-[13px] font-semibold text-[#8e8e93]">
          Podkategorie (nepovinné)
          <input
            value={childName}
            onChange={(event) => setChildName(event.target.value)}
            aria-label="Podkategorie"
            placeholder="např. Lékárna"
            className="mt-1 h-11 w-full rounded-xl bg-white px-3 text-base font-normal text-[#1c1c1e] outline-none ring-[#007AFF] focus-visible:ring-2"
          />
        </label>
      )}
      <p className="mt-4 text-[13px] font-semibold text-[#8e8e93]">Ikona</p>
      <div className="mt-2 flex items-center gap-3">
        <CategoryMark category={draft} size={44} />
        <span className="text-[15px] text-[#6d6d72]">Vybraná ikona</span>
      </div>
      <IconPicker icon={icon} color={palette.color} tint={palette.tint} onIcon={setIcon} />
      <p className="mt-4 text-[13px] font-semibold text-[#8e8e93]">Barva</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {CATEGORY_COLORS.map((item, index) => (
          <button
            key={item.color}
            type="button"
            aria-label={`Barva ${index + 1}`}
            onClick={() => setColorIndex(index)}
            className={`h-11 w-11 rounded-full ${colorIndex === index ? "ring-2 ring-[#1c1c1e] ring-offset-2" : ""}`}
            style={{ background: item.color }}
          />
        ))}
      </div>
      {error && <p className="mt-3 text-[14px] text-[#ff3b30]">{error}</p>}
      <Button type="button" className="mt-5 w-full" onClick={save}>
        Uložit
      </Button>
    </div>
  );
}
