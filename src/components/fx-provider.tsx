"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { loadFxBook, yearsForPayments } from "@/lib/fx-load";
import type { FxBook } from "@/lib/fx";

const FxContext = createContext<FxBook | null>(null);

export function FxProvider({
  transactions,
  children,
}: {
  transactions: Array<{ currency: string | null; booked_at: string }>;
  children: ReactNode;
}) {
  const [book, setBook] = useState<FxBook | null>(null);
  const years = yearsForPayments(transactions).join(",");

  useEffect(() => {
    let cancelled = false;
    void loadFxBook(years.split(",").filter(Boolean)).then((next) => {
      if (!cancelled) setBook(next);
    });
    return () => {
      cancelled = true;
    };
  }, [years]);

  return <FxContext.Provider value={book}>{children}</FxContext.Provider>;
}

export function useFx(): FxBook | null {
  return useContext(FxContext);
}
