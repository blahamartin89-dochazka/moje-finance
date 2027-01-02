"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CategoryMark } from "./category-mark";
import { moveCategoryId } from "@/lib/categories";
import type { Category } from "@/lib/types";

function siblingKey(category: Category): string {
  return category.parent_id ?? "";
}

export function CategoryOrderBar({
  editing,
  canEdit,
  onEdit,
  onDone,
}: {
  editing: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onDone: () => void;
}) {
  if (!canEdit && !editing) return null;
  if (editing) {
    return (
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[14px] leading-snug text-[#6d6d72]">Přetáhni dlaždice prstem.</p>
        <button
          type="button"
          className="press min-h-11 shrink-0 rounded-full bg-[#007AFF] px-4 text-[15px] font-semibold text-white"
          onClick={onDone}
        >
          Hotovo
        </button>
      </div>
    );
  }
  return (
    <div className="mb-3 flex justify-end">
      <button type="button" className="press min-h-11 px-1 text-[15px] font-semibold text-[#007AFF]" onClick={onEdit}>
        Upravit pořadí
      </button>
    </div>
  );
}

function useTileReorder({
  categories,
  editing,
  onReorder,
}: {
  categories: Category[];
  editing: boolean;
  onReorder?: (orderedIds: string[]) => void;
}) {
  const ids = categories.map((item) => item.id);
  const idsKey = ids.join("|");
  const [order, setOrder] = useState(ids);
  const orderRef = useRef(order);
  const dragId = useRef<string | null>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const byId = new Map(categories.map((item) => [item.id, item]));

  useEffect(() => {
    if (dragId.current) return;
    const next = idsKey ? idsKey.split("|") : [];
    setOrder(next);
    orderRef.current = next;
  }, [idsKey]);

  function tileIdAt(x: number, y: number): string | null {
    const node = document.elementFromPoint(x, y);
    const tile = node instanceof Element ? node.closest("[data-order-id]") : null;
    return tile?.getAttribute("data-order-id") ?? null;
  }

  function onPointerDown(id: string, event: ReactPointerEvent<HTMLButtonElement>) {
    if (!editing) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragId.current = id;
    start.current = { x: event.clientX, y: event.clientY };
    moved.current = false;
    setDraggingId(id);
  }

  function onPointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!editing || !dragId.current || !start.current) return;
    const dx = event.clientX - start.current.x;
    const dy = event.clientY - start.current.y;
    if (!moved.current && dx * dx + dy * dy < 36) return;
    moved.current = true;
    const overId = tileIdAt(event.clientX, event.clientY);
    if (!overId || overId === dragId.current) return;
    const fromCat = byId.get(dragId.current);
    const toCat = byId.get(overId);
    if (!fromCat || !toCat || siblingKey(fromCat) !== siblingKey(toCat)) return;
    const from = orderRef.current.indexOf(dragId.current);
    const to = orderRef.current.indexOf(overId);
    const next = moveCategoryId(orderRef.current, from, to);
    if (next === orderRef.current) return;
    orderRef.current = next;
    setOrder(next);
  }

  function finishDrag() {
    if (!editing || !dragId.current) return;
    const next = orderRef.current;
    const changed = moved.current && next.join("|") !== ids.join("|");
    dragId.current = null;
    start.current = null;
    setDraggingId(null);
    if (changed) onReorder?.(next);
  }

  const shown = order.map((id) => byId.get(id)).filter((item): item is Category => Boolean(item));
  const extras = categories.filter((item) => !order.includes(item.id));

  return {
    shown: extras.length ? [...shown, ...extras] : shown,
    draggingId,
    bind: (id: string) => ({
      "data-order-id": id,
      onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => onPointerDown(id, event),
      onPointerMove,
      onPointerUp: finishDrag,
      onPointerCancel: finishDrag,
    }),
  };
}

export function CategoryTileGrid({
  categories,
  onPick,
  onReorder,
  footer,
  disabled,
  editing = false,
  columns = 2,
  size = "large",
  selectedId,
  caption,
}: {
  categories: Category[];
  onPick: (id: string) => void;
  onReorder?: (orderedIds: string[]) => void;
  footer?: ReactNode;
  disabled?: boolean;
  editing?: boolean;
  columns?: 2 | 3;
  size?: "large" | "compact";
  selectedId?: string | null;
  caption?: string | null;
}) {
  const reorder = useTileReorder({ categories, editing, onReorder });
  const large = size === "large";
  return (
    <div className={`grid gap-3 ${columns === 3 ? "grid-cols-3 gap-2" : "grid-cols-2"}`}>
      {reorder.shown.map((category) => {
        const active = selectedId === category.id;
        return (
          <button
            key={category.id}
            type="button"
            data-category={category.id}
            disabled={disabled && !editing}
            onClick={() => {
              if (editing || disabled) return;
              onPick(category.id);
            }}
            className={`press flex flex-col items-center justify-center px-3 disabled:opacity-40 ${
              large ? "surface min-h-[118px] gap-2.5 py-4" : "min-h-11 gap-1 rounded-2xl px-2 py-2"
            } ${editing ? "tile-edit" : ""} ${reorder.draggingId === category.id ? "tile-dragging" : ""} ${
              active ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : !large ? "bg-[#f6f6f8]" : ""
            }`}
            {...reorder.bind(category.id)}
          >
            <CategoryMark category={category} size={large ? 48 : 32} />
            <span className={`text-center font-semibold text-[#1c1c1e] ${large ? "text-[15px] leading-tight" : "text-[12px]"}`}>
              {category.label}
            </span>
            {active && caption ? <span className="text-center text-[11px] font-medium text-[#3a3a3c]">{caption}</span> : null}
          </button>
        );
      })}
      {footer}
    </div>
  );
}

export function SubcategoryTileGrid({
  categories,
  onPick,
  onReorder,
  editing = false,
  selectedId,
  extras,
}: {
  categories: Category[];
  onPick: (id: string) => void;
  onReorder?: (orderedIds: string[]) => void;
  editing?: boolean;
  selectedId?: string | null;
  extras?: ReactNode;
}) {
  const reorder = useTileReorder({ categories, editing, onReorder });
  return (
    <div className="grid grid-cols-2 gap-3">
      {reorder.shown.map((category) => (
        <button
          key={category.id}
          type="button"
          data-category={category.id}
          onClick={() => {
            if (editing) return;
            onPick(category.id);
          }}
          className={`press surface flex min-h-[88px] flex-col items-center justify-center px-3 py-3 ${
            editing ? "tile-edit" : ""
          } ${reorder.draggingId === category.id ? "tile-dragging" : ""} ${
            selectedId === category.id ? "bg-[#e8f1ff] ring-2 ring-[#007AFF]" : ""
          }`}
          {...reorder.bind(category.id)}
        >
          <span className="text-center text-[16px] font-semibold">{category.label}</span>
        </button>
      ))}
      {extras}
    </div>
  );
}
