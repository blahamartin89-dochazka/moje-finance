"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { loadFxBook, yearsForPayments } from "@/lib/fx-load";
import type { FxBook } from "@/lib/fx";

const FxContext = createContext<FxBook | null>(null);
const FxRefreshContext = createContext<() => Promise<void>>(async () => undefined);

export function FxProvider({
  transactions,
  children,
}: {
  transactions: Array<{ currency: string | null; booked_at: string }>;
  children: ReactNode;
}) {
  const [book, setBook] = useState<FxBook | null>(null);
  const years = yearsForPayments(transactions).join(",");

  const load = useCallback(async (force: boolean) => {
    const next = await loadFxBook(years.split(",").filter(Boolean), new Date(), undefined, undefined, force);
    setBook(next);
  }, [years]);

  useEffect(() => {
    let cancelled = false;
    void loadFxBook(years.split(",").filter(Boolean)).then((next) => {
      if (!cancelled) setBook(next);
    });
    return () => {
      cancelled = true;
    };
  }, [years]);

  const refresh = useCallback(async () => {
    await load(true);
  }, [load]);

  return (
    <FxContext.Provider value={book}>
      <FxRefreshContext.Provider value={refresh}>{children}</FxRefreshContext.Provider>
    </FxContext.Provider>
  );
}

export function useFx(): FxBook | null {
  return useContext(FxContext);
}

export function useFxRefresh(): () => Promise<void> {
  return useContext(FxRefreshContext);
}
