"use client";

import { useCallback, useEffect, useState } from "react";
import type { CryptoHolding, CryptoTrade } from "@/lib/crypto-trades";
import { getSupabase } from "@/lib/supabase";
import { statusFromQueryError } from "@/lib/refresh-feedback";

const TRADE_COLUMNS = "id,traded_at,asset,side,quantity,price_czk";
const HOLDING_COLUMNS = "asset,quantity,as_of,created_at,note";

export function useBitcoinBook(enabled: boolean, reloadKey = 0) {
  const [trades, setTrades] = useState<CryptoTrade[]>([]);
  const [holdings, setHoldings] = useState<CryptoHolding[]>([]);
  const [ready, setReady] = useState(false);

  const refresh = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase) {
      setTrades([]);
      setHoldings([]);
      setReady(true);
      return true;
    }
    const session = await supabase.auth.getSession();
    if (!session.data.session) {
      setTrades([]);
      setHoldings([]);
      setReady(true);
      return true;
    }
    const [tradeRes, holdingRes] = await Promise.all([
      supabase.from("finance_crypto_trades").select(TRADE_COLUMNS),
      supabase.from("finance_crypto_holdings").select(HOLDING_COLUMNS),
    ]);
    if (!tradeRes.error && tradeRes.data) setTrades(tradeRes.data.map(normalizeTrade));
    if (!holdingRes.error && holdingRes.data) setHoldings(holdingRes.data.map(normalizeHolding));
    setReady(true);
    return statusFromQueryError(tradeRes.error) === "ok" && statusFromQueryError(holdingRes.error) === "ok";
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
  }, [enabled, reloadKey, refresh]);

  return { trades, holdings, ready, refresh };
}

function normalizeTrade(row: Record<string, unknown>): CryptoTrade {
  const side = row.side === "sell" ? "sell" : "buy";
  return {
    id: String(row.id),
    traded_at: String(row.traded_at),
    asset: String(row.asset ?? "BTC"),
    side,
    quantity: asNumber(row.quantity),
    price_czk: asNumber(row.price_czk),
  };
}

function normalizeHolding(row: Record<string, unknown>): CryptoHolding {
  return {
    asset: String(row.asset ?? "BTC"),
    quantity: asNumber(row.quantity),
    as_of: String(row.as_of),
    created_at: String(row.created_at ?? row.as_of),
    note: row.note == null ? null : String(row.note),
  };
}

function asNumber(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  return Number.isFinite(number) ? number : 0;
}
