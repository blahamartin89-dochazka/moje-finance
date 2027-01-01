"use client";

import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { cn } from "@/lib/utils";

export const Sheet = Dialog.Root;
export const SheetClose = Dialog.Close;

export function SheetContent({
  title,
  description,
  children,
  className,
  headerAction,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
  headerAction?: React.ReactNode;
}) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
      <Dialog.Content
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 mx-auto max-h-[92dvh] w-full max-w-[430px] overflow-y-auto rounded-t-[28px] bg-white px-5 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl outline-none",
          className,
        )}
      >
        <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-[#e5e5ea]" />
        <div className="flex items-start justify-between gap-3">
          <Dialog.Title className="min-w-0 flex-1 text-[20px] font-bold tracking-tight text-[#1c1c1e]">{title}</Dialog.Title>
          {headerAction}
          <Dialog.Close asChild>
            <button type="button" aria-label="Zavřít" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#f2f2f7] text-[22px] leading-none text-[#1c1c1e]">
              ×
            </button>
          </Dialog.Close>
        </div>
        <Dialog.Description className={description ? "mt-1 text-sm text-[#8e8e93]" : "sr-only"}>
          {description ?? title}
        </Dialog.Description>
        <div className="mt-4">{children}</div>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
