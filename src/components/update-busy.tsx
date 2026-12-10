"use client";

import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";

const BusyContext = createContext<((id: string, on: boolean) => void) | null>(null);

/** Forms call this so an update does not reload while they are open. */
export function UpdateBusyProvider({
  children,
  onChange,
}: {
  children: ReactNode;
  onChange: (busy: boolean) => void;
}) {
  const counts = useRef(new Map<string, number>());
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const notify = useCallback((id: string, on: boolean) => {
    const map = counts.current;
    const next = (map.get(id) ?? 0) + (on ? 1 : -1);
    if (next <= 0) map.delete(id);
    else map.set(id, next);
    onChangeRef.current(map.size > 0);
  }, []);
  return <BusyContext.Provider value={notify}>{children}</BusyContext.Provider>;
}

export function useHoldUpdate(id: string, hold = true) {
  const notify = useContext(BusyContext);
  useEffect(() => {
    if (!notify || !hold) return;
    notify(id, true);
    return () => notify(id, false);
  }, [notify, id, hold]);
}
