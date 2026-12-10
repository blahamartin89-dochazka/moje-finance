"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FileText, House, LineChart, Tags, Wallet } from "lucide-react";
import { AssignScreen } from "./assign-screen";
import { AuthScreen } from "./auth-screen";
import { ContractsScreen } from "./contracts-screen";
import { InvestmentsScreen } from "./investments-screen";
import { NewPasswordScreen } from "./new-password-screen";
import { OverviewScreen } from "./overview-screen";
import { PaycheckScreen } from "./paycheck-screen";
import { PaymentSheet } from "./payment-sheet";
import {
  addCash,
  assignCategory,
  deleteTransaction,
  importEmail,
  restoreDemo,
  restoreTransactions,
  setIncome,
  splitTransaction,
  startFresh,
  updateSettings,
  updateTransaction,
} from "@/lib/actions";
import { ensureTransferCategory } from "@/lib/categories";
import { pragueMonthKey, queueLabel, shiftMonth } from "@/lib/format";
import { createDemoState } from "@/lib/sample";
import { unassignedPayments } from "@/lib/select";
import { loadLocalOnly, loadState, saveLocalOnly, saveState } from "@/lib/storage";
import { clearRecoveryPending, recoveryPending } from "@/lib/password";
import { ensureAppConfig, getSupabase, hasSupabaseConfig } from "@/lib/supabase";
import { pushState, syncWithSupabase } from "@/lib/sync";
import type { AppState } from "@/lib/types";

type Tab = "prehled" | "priradit" | "vyplata" | "investice" | "smlouvy";

export function FinanceApp() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<Tab>("prehled");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [localOnly, setLocalOnly] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const stateRef = useRef<AppState | null>(null);
  const recoveryRef = useRef(false);
  stateRef.current = state;

  useEffect(() => {
    const saved = loadState();
    const initial = saved && !saved.demo ? saved : (saved ?? createDemoState());
    setState(initial);
    setLocalOnly(loadLocalOnly());
    if (recoveryPending()) {
      recoveryRef.current = true;
      setRecovery(true);
    }
    let cancelled = false;
    let unsubscribe: () => void = () => undefined;
    void ensureAppConfig().then(() => {
      if (cancelled) return;
      const supabase = getSupabase();
      if (!supabase) {
        setAuthReady(true);
        if (!hasSupabaseConfig()) setLocalOnly(true);
        return;
      }
      const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
        if (cancelled) return;
        if (event === "PASSWORD_RECOVERY") {
          recoveryRef.current = true;
          setRecovery(true);
          setRecoveryFailed(false);
        }
        if (!session) {
          if (event === "INITIAL_SESSION" && recoveryRef.current) {
            recoveryRef.current = false;
            clearRecoveryPending();
            setRecovery(false);
            setRecoveryFailed(true);
          }
          setAccountEmail(null);
          setAuthReady(true);
          return;
        }
        setAccountEmail(session.user.email ?? null);
        setLocalOnly(false);
        saveLocalOnly(false);
        if ((event === "INITIAL_SESSION" || event === "SIGNED_IN") && !recoveryRef.current) {
          const current = stateRef.current ?? initial;
          void syncWithSupabase(current).then((result) => {
            if (cancelled) return;
            if (result.status === "ok") setState(result.state);
            else if (result.status === "offline") setBanner("Offline. Ukazuju, co je uložené v telefonu.");
          });
        }
        setAuthReady(true);
      });
      unsubscribe = () => subscription.subscription.unsubscribe();
    });
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
      navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => undefined);
    }
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!state) return;
    const categories = ensureTransferCategory(state.settings.categories);
    if (categories === state.settings.categories) {
      saveState(state);
      return;
    }
    setState({
      ...state,
      settings: { ...state.settings, categories, updated_at: new Date().toISOString() },
    });
  }, [state]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const commit = useCallback((next: AppState) => {
    stateRef.current = next;
    setState(next);
    if (!accountEmail || next.demo) return;
    const snapshot = next;
    void pushState(snapshot).then((result) => {
      if (result.status === "ok") {
        const pushed = new Set(snapshot.pendingDeletes);
        setState((current) =>
          current
            ? { ...current, pendingDeletes: current.pendingDeletes.filter((id) => !pushed.has(id)) }
            : current,
        );
        setBanner(null);
      } else if (result.status === "denied") {
        setBanner("Nejsi přihlášený. Změna zůstala v telefonu.");
      } else if (result.status === "offline") {
        setBanner("Offline. Ukazuju, co je uložené v telefonu.");
      }
    });
  }, [accountEmail]);

  const editing = state?.transactions.find((row) => row.id === editingId) ?? null;
  const queueCount = state ? unassignedPayments(state.transactions).length : 0;

  function changeMonth(delta: number) {
    if (!state) return;
    setState({ ...state, month: shiftMonth(state.month, delta) });
  }

  function finishRecovery() {
    clearRecoveryPending();
    recoveryRef.current = false;
    setRecovery(false);
    setRecoveryFailed(false);
    const current = stateRef.current;
    if (!current) return;
    void syncWithSupabase(current).then((result) => {
      if (result.status === "ok") setState(result.state);
      else if (result.status === "offline") setBanner("Offline. Ukazuju, co je uložené v telefonu.");
    });
  }

  if (!state || !authReady) return <ShellSkeleton />;
  if (recovery && !recoveryFailed) {
    return <NewPasswordScreen email={accountEmail} onDone={finishRecovery} />;
  }
  if (hasSupabaseConfig() && !accountEmail && !localOnly) {
    return (
      <AuthScreen
        notice={recoveryFailed ? "Odkaz vypršel. Pošli si nový e-mail z přihlášení." : undefined}
        onLocal={() => {
          saveLocalOnly(true);
          setLocalOnly(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#e4e4e9] text-[#1c1c1e]">
      <div className="relative mx-auto flex h-dvh w-full max-w-[430px] flex-col bg-[#f2f2f7]">
        {banner && (
          <p className="bg-[#fff6dd] px-5 py-2 text-center text-[13px] text-[#6d5a1e]">{banner}</p>
        )}
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain" data-screen={tab}>
          {tab === "prehled" && (
            <OverviewScreen
              state={state}
              now={now}
              onMonth={changeMonth}
              onAssign={() => setTab("priradit")}
              onOpen={setEditingId}
            />
          )}
          {tab === "priradit" && (
            <AssignScreen
              state={state}
              now={now}
              onAssign={(id, categoryId) => commit(assignCategory(state, id, categoryId, now))}
              onSplit={(id, part1, category1, category2) =>
                commit(splitTransaction(state, id, part1, category1, category2, now))
              }
              onAdd={(amount, categoryId) => commit(addCash(state, amount, categoryId, now))}
              onEdit={setEditingId}
            />
          )}
          {tab === "investice" && <InvestmentsScreen localRows={state.transactions} active={tab === "investice"} />}
          {tab === "smlouvy" && <ContractsScreen signedIn={Boolean(accountEmail)} active={tab === "smlouvy"} />}
          {tab === "vyplata" && (
            <PaycheckScreen
              state={state}
              onMonth={changeMonth}
              onIncome={(month, amount) => commit(setIncome(state, month, amount, now))}
              onSettings={(patch) => commit(updateSettings(state, patch, now))}
              onImport={(subject, body) => {
                const result = importEmail(state, subject, body, new Date().toISOString(), now);
                if (result.ok && result.state !== state) {
                  commit(result.state);
                  setTab("priradit");
                }
                return result.message;
              }}
              onFresh={() => commit(startFresh(state, now))}
              onDemo={
                accountEmail
                  ? undefined
                  : () => {
                      const demo = restoreDemo(now);
                      setState({ ...demo, month: pragueMonthKey(now) });
                      setTab("prehled");
                    }
              }
              accountEmail={accountEmail}
              onLogout={() => {
                const supabase = getSupabase();
                void supabase?.auth.signOut();
                saveLocalOnly(false);
                setLocalOnly(false);
                setAccountEmail(null);
              }}
            />
          )}
        </main>

        <nav
          aria-label="Obrazovky"
          className="flex shrink-0 border-t border-black/10 bg-white/92 px-2 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))] backdrop-blur"
        >
          <TabButton active={tab === "prehled"} label="Přehled" onClick={() => setTab("prehled")}>
            <House size={23} strokeWidth={tab === "prehled" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton
            active={tab === "priradit"}
            label="Přiřadit"
            badge={queueCount}
            onClick={() => setTab("priradit")}
          >
            <Tags size={23} strokeWidth={tab === "priradit" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton active={tab === "vyplata"} label="Výplata" onClick={() => setTab("vyplata")}>
            <Wallet size={22} strokeWidth={tab === "vyplata" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton active={tab === "investice"} label="Investice" onClick={() => setTab("investice")}>
            <LineChart size={22} strokeWidth={tab === "investice" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton active={tab === "smlouvy"} label="Smlouvy" onClick={() => setTab("smlouvy")}>
            <FileText size={22} strokeWidth={tab === "smlouvy" ? 2.3 : 1.8} />
          </TabButton>
        </nav>

        {toast && (
          <div className="absolute inset-x-4 bottom-[calc(68px+env(safe-area-inset-bottom))] z-30 flex items-center justify-between gap-3 rounded-2xl bg-[#1c1c1e] px-4 py-3 text-white shadow-lg">
            <p className="text-[14px]">{toast.text}</p>
            {toast.undo && (
              <button type="button" className="text-[14px] font-semibold text-[#64b5ff]" onClick={toast.undo}>
                Vrátit
              </button>
            )}
          </div>
        )}

        <PaymentSheet
          payment={editing}
          categories={state.settings.categories}
          onClose={() => setEditingId(null)}
          onSave={(id, patch) => commit(updateTransaction(state, id, patch, now))}
          onDelete={(id) => {
            const rows = state.transactions.filter((row) => row.id === id || row.split_parent_id === id);
            commit(deleteTransaction(state, id));
            setToast({
              text: "Smazáno",
              undo: () => {
                const current = stateRef.current;
                if (current) commit(restoreTransactions(current, rows));
                setToast(null);
              },
            });
          }}
        />
      </div>
    </div>
  );
}

function TabButton({
  active,
  label,
  badge = 0,
  onClick,
  children,
}: {
  active: boolean;
  label: string;
  badge?: number;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={badge > 0 ? `${label}, ${queueLabel(badge)}` : label}
      className={`relative flex flex-1 flex-col items-center gap-0.5 py-1 text-[10px] font-medium ${active ? "text-[#007AFF]" : "text-[#8e8e93]"}`}
    >
      <span className="relative">
        {children}
        {badge > 0 && (
          <span className="absolute -top-1.5 -right-2 grid min-w-[16px] place-items-center rounded-full bg-[#ff3b30] px-1 text-[10px] leading-4 font-bold text-white">
            {badge}
          </span>
        )}
      </span>
      {label}
    </button>
  );
}

function ShellSkeleton() {
  return (
    <div className="min-h-dvh bg-[#e4e4e9]">
      <div className="mx-auto flex h-dvh w-full max-w-[430px] flex-col bg-[#f2f2f7] px-5 pt-6">
        <div className="h-9 w-40 rounded-xl bg-black/5" />
        <div className="surface mt-4 h-28" />
        <div className="surface mt-3 h-52" />
      </div>
    </div>
  );
}

