"use client";

import { useEffect, useState } from "react";
import { fetchBtcCzk, readCachedBtcPrice, writeCachedBtcPrice, type BtcPrice } from "@/lib/btc-price";

export function useBtcPrice(reloadKey = 0): BtcPrice | null {
  const [price, setPrice] = useState<BtcPrice | null>(null);
  useEffect(() => {
    const storage = window.localStorage;
    const cached = readCachedBtcPrice(storage);
    if (cached) setPrice(cached);
    let cancelled = false;
    void fetchBtcCzk()
      .then((czk) => {
        if (cancelled || czk == null) return;
        const next = { czk, at: new Date().toISOString() };
        writeCachedBtcPrice(storage, next);
        setPrice(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);
  return price;
}
