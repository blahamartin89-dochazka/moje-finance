"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis, House, LayoutGrid, LineChart, Wallet } from "lucide-react";
import { AssignScreen } from "./assign-screen";
import { UpdateBusyProvider } from "./update-busy";
import { FxProvider } from "./fx-provider";
import { NewCategorySheet } from "./new-category-sheet";
import { CategoriesScreen } from "./categories-screen";
import { CategoryDetail } from "./category-detail";
import { AuthScreen } from "./auth-screen";
import { ContractsScreen } from "./contracts-screen";
import { HomeScreen } from "./home-screen";
import { InvestmentsScreen } from "./investments-screen";
import { MoreMenu, UpcomingScreen, type MorePage } from "./more-screen";
import { NewPasswordScreen } from "./new-password-screen";
import { OverviewScreen } from "./overview-screen";
import { PaycheckScreen, SettingsPanel } from "./paycheck-screen";
import { PayScreen } from "./pay-screen";
import { SharedSplitScreen } from "./shared-split-screen";
import { PaymentSheet } from "./payment-sheet";
import {
  addCategories,
  addCategory,
  assignCategories,
  addCash,
  assignCategory,
  assignCreatedCategory,
  deleteTransaction,
  importEmail,
  restoreDemo,
  restoreTransactions,
  reorderCategories,
  setCategoryHidden,
  setIncome,
  splitPayment,
  splitTransaction,
  startFresh,
  moveSubcategory,
  updateSettings,
  unmergePair,
  updateTransaction,
} from "@/lib/actions";
import { APP_VERSION, CHANGELOG } from "@/lib/version";
import { highestSeen, unseenNews } from "@/lib/news";
import { childCategories, ensureIncomeCategories, ensureTransferCategory, shouldOfferSubcategory } from "@/lib/categories";
import { pragueMonthKey, queueLabel, shiftMonth } from "@/lib/format";
import { createDemoState } from "@/lib/sample";
import { unassignedPayments } from "@/lib/select";
import { loadLocalOnly, loadState, saveLocalOnly, saveState } from "@/lib/storage";
import { clearRecoveryPending, recoveryPending } from "@/lib/password";
import { AUTO_RELOAD_LIMIT, decideUpdate, decideWorkerReload, RELOAD_ATTEMPTS, RELOAD_FLAG, workerCacheName } from "@/lib/app-update";
import { ensureAppConfig, getSupabase, hasSupabaseConfig } from "@/lib/supabase";
import { countNewPayments, type PaymentsRefreshResult } from "@/lib/refresh-feedback";
import { pushState, syncWithSupabase } from "@/lib/sync";
import { syncRevolutFromEdge } from "@/lib/revolut-sync";
import type { AppState } from "@/lib/types";

type Tab = "prehled" | "platby" | "kategorie" | "investice" | "vice";

export function FinanceApp() {
  const [state, setState] = useState<AppState | null>(null);
  const [tab, setTab] = useState<Tab>("prehled");
  const [morePage, setMorePage] = useState<MorePage | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [subOffer, setSubOffer] = useState<{ ids: string[]; parentId: string; token: number } | null>(null);
  const [subCreating, setSubCreating] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);
  const [localOnly, setLocalOnly] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [recoveryFailed, setRecoveryFailed] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [hideAmounts, setHideAmounts] = useState(false);
  const [newsMode, setNewsMode] = useState<null | "new" | "all">(null);
  const [now, setNow] = useState(() => new Date());
  const stateRef = useRef<AppState | null>(null);
  const recoveryRef = useRef(false);
  const syncingCount = useRef(0);
  const applyUpdateRef = useRef<() => void>(() => {});
  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const updateWaiting = useRef(false);
  const blockReloadRef = useRef(false);
  const [formBusy, setFormBusy] = useState(false);
  const [syncTick, setSyncTick] = useState(0);
  stateRef.current = state;

  function trackSync<T>(promise: Promise<T>): Promise<T> {
    syncingCount.current += 1;
    setSyncTick((count) => count + 1);
    return promise.finally(() => {
      syncingCount.current = Math.max(0, syncingCount.current - 1);
      setSyncTick((count) => count + 1);
      applyUpdateRef.current();
    });
  }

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
          void trackSync(syncWithSupabase(current)).then((result) => {
            if (cancelled) return;
            if (result.status === "ok") setState(result.state);
            else if (result.status === "offline") setBanner("Offline. Ukazuju, co je uložené v telefonu.");
          });
        }
        setAuthReady(true);
      });
      unsubscribe = () => subscription.subscription.unsubscribe();
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  blockReloadRef.current = formBusy || assigning || Boolean(editingId) || Boolean(categoryId);
  const screenBusy = Boolean(
    assigning || editingId || categoryId || newsMode || recovery || (hasSupabaseConfig() && !accountEmail && !localOnly),
  );
  applyUpdateRef.current = () => {
    const decision = decideUpdate({
      updateReady: updateWaiting.current,
      busy: screenBusy || formBusy,
      syncing: syncingCount.current > 0,
      failedReloads: Number(sessionStorage.getItem(RELOAD_ATTEMPTS) || "0"),
    });
    if (decision === "reload") {
      if (stateRef.current) saveState(stateRef.current);
      const attempts = Number(sessionStorage.getItem(RELOAD_ATTEMPTS) || "0") + 1;
      sessionStorage.setItem(RELOAD_ATTEMPTS, String(attempts));
      sessionStorage.setItem(RELOAD_FLAG, "1");
      registrationRef.current?.waiting?.postMessage({ type: "SKIP_WAITING" });
      window.location.reload();
      return;
    }
    setUpdateReady(decision === "chip");
  };

  useEffect(() => {
    applyUpdateRef.current();
  }, [screenBusy, formBusy, syncTick]);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    const justReloaded = sessionStorage.getItem(RELOAD_FLAG) === "1";
    if (justReloaded) sessionStorage.removeItem(RELOAD_FLAG);
    let ignoreControllerChange = justReloaded;
    let hadController = Boolean(navigator.serviceWorker.controller);

    const markReady = () => {
      updateWaiting.current = true;
      applyUpdateRef.current();
    };
    const watch = (worker: ServiceWorker | null) => {
      worker?.addEventListener("statechange", () => {
        if (worker.state === "installed" || worker.state === "activated") {
          if (navigator.serviceWorker.controller) markReady();
        }
      });
    };
    const onController = () => {
      if (ignoreControllerChange) {
        ignoreControllerChange = false;
        hadController = true;
        return;
      }
      if (!hadController) {
        hadController = true;
        return;
      }
      markReady();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onController);

    void navigator.serviceWorker
      .register(`${base}/sw.js`, { scope: `${base}/`, updateViaCache: "none" })
      .then((next) => {
        registrationRef.current = next;
        const attempts = Number(sessionStorage.getItem(RELOAD_ATTEMPTS) || "0");
        if (!next.waiting) sessionStorage.removeItem(RELOAD_ATTEMPTS);
        else if (justReloaded && attempts >= AUTO_RELOAD_LIMIT) setUpdateReady(true);
        else if (navigator.serviceWorker.controller) markReady();
        next.addEventListener("updatefound", () => watch(next.installing));
        return next.update();
      })
      .catch(() => undefined);

    const reloadIfStale = async () => {
      try {
        const response = await fetch(`${base}/sw.js`, { cache: "no-store" });
        if (!response.ok) return;
        const cache = workerCacheName(await response.text());
        const decision = decideWorkerReload({
          pageVersion: APP_VERSION,
          workerCache: cache,
          alreadyTried: sessionStorage.getItem("mz-sw-target"),
          formBusy: blockReloadRef.current,
        });
        if (decision === "reload" && cache) {
          sessionStorage.setItem("mz-sw-target", cache);
          if (stateRef.current) saveState(stateRef.current);
          window.location.reload();
        }
      } catch {
        // Offline. The open page stays.
      }
    };
    const onWorkerMessage = (event: MessageEvent) => {
      if (event.data?.type === "RELOAD") void reloadIfStale();
    };
    navigator.serviceWorker.addEventListener("message", onWorkerMessage);
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      const registration = registrationRef.current;
      void registration
        ?.update()
        .then(() => {
          if (registration?.waiting) markReady();
          else applyUpdateRef.current();
          return reloadIfStale();
        })
        .catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onVisible);
    void reloadIfStale();
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onController);
      navigator.serviceWorker.removeEventListener("message", onWorkerMessage);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    if (!state) return;
    const categories = ensureIncomeCategories(ensureTransferCategory(state.settings.categories));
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
    setHideAmounts(window.localStorage.getItem("mojeFinance.hideAmounts") === "1");
  }, []);

  const seenChangelog = highestSeen(
    typeof window === "undefined" ? null : window.localStorage.getItem("mz-seen-changelog"),
    state?.settings.changelog_seen,
  );
  const freshNews = unseenNews(CHANGELOG, seenChangelog);
  useEffect(() => {
    if (freshNews.length === 0) {
      setNewsMode((mode) => (mode === "new" ? null : mode));
      return;
    }
    setNewsMode((mode) => mode ?? "new");
  }, [freshNews.length, seenChangelog]);

  useEffect(() => {
    if (!accountEmail) return;
    const refresh = () => {
      if (document.visibilityState === "hidden") return;
      const current = stateRef.current;
      if (!current || current.demo) return;
      void trackSync(syncWithSupabase(current)).then((result) => {
        if (result.status === "ok") setState(result.state);
      });
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [accountEmail]);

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
    void trackSync(pushState(snapshot)).then((result) => {
      if (result.status === "ok") {
        const pushed = new Set(snapshot.pendingDeletes);
        setState((current) => {
          if (!current) return current;
          return {
            ...current,
            pendingDeletes: current.pendingDeletes.filter((id) => !pushed.has(id)),
            dirtyIds: (current.dirtyIds ?? []).filter((id) => {
              const nowRow = current.transactions.find((row) => row.id === id);
              const thenRow = snapshot.transactions.find((row) => row.id === id);
              return nowRow?.client_updated_at !== thenRow?.client_updated_at;
            }),
            unmergedIds: (current.unmergedIds ?? []).filter((id) => {
              const nowRow = current.transactions.find((row) => row.id === id);
              const thenRow = snapshot.transactions.find((row) => row.id === id);
              return nowRow?.client_updated_at !== thenRow?.client_updated_at;
            }),
          };
        });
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

  useEffect(() => {
    if (!subOffer || subCreating) return;
    const timer = window.setTimeout(() => setSubOffer(null), 5000);
    return () => window.clearTimeout(timer);
  }, [subOffer, subCreating]);

  function noteParentAssignment(next: AppState, ids: string[], categoryId: string) {
    const label = next.settings.categories.find((item) => item.id === categoryId)?.label ?? "kategorii";
    setToast({ text: `Přiřazeno do ${label}.` });
    if (!shouldOfferSubcategory(next.settings.categories, categoryId) || ids.length === 0) {
      setSubOffer(null);
      return;
    }
    setSubCreating(false);
    setSubOffer({ ids, parentId: categoryId, token: Date.now() });
  }

  function openMore(page: MorePage) {
    if (page === "novinky") {
      setNewsMode("all");
      return;
    }
    setMorePage(page);
    setTab("vice");
  }

  function finishRecovery() {
    clearRecoveryPending();
    recoveryRef.current = false;
    setRecovery(false);
    setRecoveryFailed(false);
    const current = stateRef.current;
    if (!current) return;
    void trackSync(syncWithSupabase(current)).then((result) => {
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

  function dismissNews() {
    window.localStorage.setItem("mz-seen-changelog", APP_VERSION);
    setNewsMode(null);
    if (!state || state.settings.changelog_seen === APP_VERSION) return;
    commit(updateSettings(state, { changelog_seen: APP_VERSION }, now));
  }

  const newsItems = newsMode === "all" ? CHANGELOG : freshNews;

  return (
    <UpdateBusyProvider onChange={setFormBusy}>
    <FxProvider transactions={state.transactions}>
    <div className="min-h-dvh bg-[#e4e4e9] text-[#1c1c1e]" data-hide-amounts={hideAmounts ? "1" : "0"}>
      <div className="relative mx-auto flex h-dvh w-full max-w-[430px] flex-col bg-[#f2f2f7]">
        {banner && (
          <p className="bg-[#fff6dd] px-5 py-2 text-center text-[13px] text-[#6d5a1e]">{banner}</p>
        )}
        <main className={`min-h-0 flex-1 overscroll-contain ${newsMode ? "overflow-hidden" : "overflow-y-auto"}`} data-screen={tab}>
          {tab === "prehled" && (
            <HomeScreen
              state={state}
              now={now}
              signedIn={Boolean(accountEmail)}
              active={tab === "prehled"}
              hideAmounts={hideAmounts}
              onToggleAmounts={() => {
                setHideAmounts((current) => {
                  const next = !current;
                  window.localStorage.setItem("mojeFinance.hideAmounts", next ? "1" : "0");
                  return next;
                });
              }}
              onOpenPlatby={() => setTab("platby")}
              onOpenInvestice={() => setTab("investice")}
              onOpenCategory={(id) => {
                setTab("kategorie");
                setCategoryId(id);
              }}
              onOpenCoPlatím={() => {
                setTab("vice");
                setMorePage("coplatim");
              }}
              onOpenSharedSplit={() => {
                setTab("vice");
                setMorePage("spolecne");
              }}
              onRefreshData={async (): Promise<PaymentsRefreshResult> => {
                const current = stateRef.current;
                if (!current || !accountEmail) return { status: "skipped", added: 0 };
                const before = current.transactions.map((row) => row.id);
                const rev = await trackSync(syncRevolutFromEdge());
                if (rev.status === "denied") return { status: "denied", added: 0 };
                const result = await trackSync(syncWithSupabase(current));
                if (result.status === "ok") {
                  setState(result.state);
                  setBanner(null);
                  return {
                    status: "ok",
                    added: countNewPayments(before, result.state.transactions),
                    revolutAdded: rev.status === "ok" ? rev.inserted : 0,
                    revolutError: rev.status === "error" ? rev.message : null,
                  };
                }
                if (result.status === "offline") return { status: "offline", added: 0 };
                if (result.status === "denied") return { status: "denied", added: 0 };
                return { status: "skipped", added: 0 };
              }}
            />
          )}
          {tab === "platby" && (
            <OverviewScreen
              state={state}
              now={now}
              onMonth={changeMonth}
              onAssign={() => setAssigning(true)}
              onOpen={setEditingId}
              onRefresh={async (): Promise<PaymentsRefreshResult> => {
                const current = stateRef.current;
                if (!current || !accountEmail) return { status: "skipped", added: 0 };
                const before = current.transactions.map((row) => row.id);
                const rev = await trackSync(syncRevolutFromEdge());
                if (rev.status === "denied") return { status: "denied", added: 0 };
                const result = await trackSync(syncWithSupabase(current));
                if (result.status === "ok") {
                  setState(result.state);
                  setBanner(null);
                  return {
                    status: "ok",
                    added: countNewPayments(before, result.state.transactions),
                    revolutAdded: rev.status === "ok" ? rev.inserted : 0,
                    revolutError: rev.status === "error" ? rev.message : null,
                  };
                }
                if (result.status === "offline") return { status: "offline", added: 0 };
                if (result.status === "denied") return { status: "denied", added: 0 };
                return { status: "skipped", added: 0 };
              }}
              onUnmerge={(id) => commit(unmergePair(state, id, now))}
            />
          )}
          {tab === "kategorie" && (
                <CategoriesScreen
                  state={state}
                  now={now}
                  onOpen={setCategoryId}
                  onCreate={(created) => commit(addCategories(state, created, now))}
                />
          )}
          {tab === "investice" && (
            <InvestmentsScreen localRows={state.transactions} active={tab === "investice"} signedIn={Boolean(accountEmail)} />
          )}
          {tab === "vice" && (
            morePage && morePage !== "novinky" ? (
              <div>
                <div className="sticky top-0 z-10 bg-[#f2f2f7]/95 px-3 pt-[max(4px,env(safe-area-inset-top))]">
                  <button type="button" className="min-h-11 px-2 text-[17px] font-semibold text-[#007AFF]" onClick={() => setMorePage(null)}>
                    Zpět
                  </button>
                </div>
                {morePage === "vyplata" && (
                  <PaycheckScreen
                    state={state}
                    onMonth={changeMonth}
                    onIncome={(month, amount) => commit(setIncome(state, month, amount, now))}
                  />
                )}
                {morePage === "spolecne" && (
                  <SharedSplitScreen
                    state={state}
                    signedIn={Boolean(accountEmail)}
                    onSave={(shared_split) => commit(updateSettings(state, { shared_split }, now))}
                  />
                )}
                {morePage === "coplatim" && (
                  <PayScreen
                    signedIn={Boolean(accountEmail)}
                    active={tab === "vice"}
                    onOpenContracts={() => setMorePage("smlouvy")}
                  />
                )}
                {morePage === "smlouvy" && <ContractsScreen signedIn={Boolean(accountEmail)} active={tab === "vice"} />}
                {morePage === "nastaveni" && (
                  <div className="px-5 pb-8">
                    <h1 className="mb-4 text-[34px] leading-none font-bold tracking-[-0.03em]">Nastavení</h1>
                    <SettingsPanel
                      state={state}
                      onSettings={(patch) => commit(updateSettings(state, patch, now))}
                      onImport={(subject, body) => {
                        const result = importEmail(state, subject, body, new Date().toISOString(), now);
                        if (result.ok && result.state !== state) {
                          commit(result.state);
                          setTab("platby");
                          setAssigning(true);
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
                              setMorePage(null);
                              setTab("prehled");
                            }
                      }
                      accountEmail={accountEmail}
                      onOpenCategory={setCategoryId}
                      onLogout={() => {
                        const supabase = getSupabase();
                        void supabase?.auth.signOut();
                        saveLocalOnly(false);
                        setLocalOnly(false);
                        setAccountEmail(null);
                      }}
                    />
                  </div>
                )}
                {morePage === "blizi" && (
                  <UpcomingScreen
                    state={state}
                    now={now}
                    signedIn={Boolean(accountEmail)}
                    onOpen={(target) => {
                      if (target === "investice") setTab("investice");
                      else if (target === "prehled") {
                        setMorePage(null);
                        setTab("prehled");
                      } else setMorePage("smlouvy");
                    }}
                  />
                )}
              </div>
            ) : (
              <MoreMenu state={state} now={now} signedIn={Boolean(accountEmail)} onOpen={openMore} />
            )
          )}
        </main>

        {updateReady && (
          <button
            type="button"
            className="absolute right-3 bottom-[calc(64px+env(safe-area-inset-bottom))] z-40 rounded-full bg-[#1c1c1e] px-3 py-2 text-[13px] font-semibold text-white shadow-lg"
            onClick={() => {
              sessionStorage.setItem(RELOAD_FLAG, "1");
              window.location.reload();
            }}
          >
            Nová verze – Obnovit
          </button>
        )}

        <nav
          aria-label="Obrazovky"
          className="relative z-30 flex shrink-0 border-t border-black/10 bg-white px-2 pt-1.5 pb-[max(8px,env(safe-area-inset-bottom))]"
        >
          <TabButton active={tab === "prehled"} label="Přehled" onClick={() => { setAssigning(false); setCategoryId(null); setTab("prehled"); }}>
            <House size={20} strokeWidth={tab === "prehled" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton active={tab === "platby"} label="Platby" badge={queueCount} onClick={() => { setAssigning(false); setCategoryId(null); setTab("platby"); }}>
            <Wallet size={20} strokeWidth={tab === "platby" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton active={tab === "kategorie"} label="Kategorie" onClick={() => { setAssigning(false); setCategoryId(null); setTab("kategorie"); }}>
            <LayoutGrid size={20} strokeWidth={tab === "kategorie" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton active={tab === "investice"} label="Investice" onClick={() => { setAssigning(false); setCategoryId(null); setTab("investice"); }}>
            <LineChart size={20} strokeWidth={tab === "investice" ? 2.3 : 1.8} />
          </TabButton>
          <TabButton active={tab === "vice"} label="Více" onClick={() => { setAssigning(false); setCategoryId(null); setMorePage(null); setTab("vice"); }}>
            <Ellipsis size={20} strokeWidth={tab === "vice" ? 2.3 : 1.8} />
          </TabButton>
        </nav>

        {categoryId && state.settings.categories.some((item) => item.id === categoryId) && (
          <CategoryDetail
            state={state}
            category={state.settings.categories.find((item) => item.id === categoryId)!}
            now={now}
            onClose={() => setCategoryId(null)}
            onRename={(id, patch) =>
              commit(
                updateSettings(state, {
                  categories: state.settings.categories.map((item) => (item.id === id ? { ...item, ...patch } : item)),
                }, now),
              )
            }
            onSaved={() => {
              setCategoryId(null);
              setToast({ text: "Změna byla uložena." });
            }}
            onReparent={(id, parentId) => {
              const parent = state.settings.categories.find((item) => item.id === parentId);
              commit(moveSubcategory(state, id, parentId, now));
              setToast({ text: `Přesunuto pod ${parent?.label ?? "kategorii"}. Platby zůstaly.` });
            }}
            onHidden={(id, hidden) => commit(setCategoryHidden(state, id, hidden, now))}
            onCreate={(created) => commit(addCategory(state, created, now))}
            onOpenPayment={setEditingId}
            onMove={(ids, categoryIdValue, created) => {
              const next = created?.length
                ? assignCreatedCategory(state, ids, created[0]!, created[1], now)
                : assignCategories(state, ids, categoryIdValue, now);
              commit(next);
              noteParentAssignment(next, ids, categoryIdValue);
            }}
          />
        )}

        {newsMode && newsItems.length > 0 && (
          <div className="absolute inset-0 z-50 flex items-end overflow-hidden overscroll-none bg-black/30 p-4">
            <div className="flex max-h-[60dvh] w-full flex-col overflow-hidden rounded-3xl bg-white p-5">
              <h2 className="shrink-0 text-[22px] font-bold">Co je nového</h2>
              <ul className="mt-3 min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-1 text-[15px] leading-5">
                {newsItems.map((item) => (
                  <li key={`${item.version}-${item.text}`}>{item.text}</li>
                ))}
              </ul>
              <button
                type="button"
                className="mt-4 min-h-11 w-full shrink-0 rounded-full bg-[#007AFF] text-[15px] font-semibold text-white"
                onClick={dismissNews}
              >
                Zavřít
              </button>
            </div>
          </div>
        )}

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

        {subOffer && (
          <div className="absolute inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] z-50 rounded-2xl bg-[#1c1c1e] px-3 py-3 text-white shadow-lg">
            <p className="text-[15px] font-semibold">
              Přiřazeno do {state.settings.categories.find((item) => item.id === subOffer.parentId)?.label ?? "kategorie"}.
            </p>
            <p className="mt-1 text-[13px] text-white/75">Podkategorie je nepovinná. Můžeš ji přeskočit.</p>
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                className="h-11 shrink-0 rounded-full bg-white px-4 text-[15px] font-semibold text-[#1c1c1e]"
                onClick={() => setSubOffer(null)}
              >
                Hotovo
              </button>
              {childCategories(state.settings.categories, subOffer.parentId).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="h-11 shrink-0 rounded-full bg-white/15 px-4 text-[15px] font-semibold"
                  onClick={() => {
                    const next = assignCategories(state, subOffer.ids, item.id, now);
                    commit(next);
                    setSubOffer(null);
                    setToast({ text: `Přiřazeno do ${item.label}.` });
                  }}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                className="h-11 shrink-0 rounded-full bg-white/15 px-4 text-[15px] font-semibold"
                onClick={() => setSubCreating(true)}
              >
                + Nová podkategorie
              </button>
            </div>
          </div>
        )}
        {subCreating && subOffer && state.settings.categories.some((item) => item.id === subOffer.parentId) && (
          <div className="fixed inset-y-0 left-1/2 z-[70] w-full max-w-[430px] -translate-x-1/2">
            <NewCategorySheet
              existing={state.settings.categories}
              parent={state.settings.categories.find((item) => item.id === subOffer.parentId)}
              onClose={() => {
                setSubCreating(false);
                setSubOffer(null);
              }}
              onSave={(created) => {
                const next = assignCreatedCategory(state, subOffer.ids, created, undefined, now);
                commit(next);
                setSubCreating(false);
                setSubOffer(null);
                setToast({ text: `Přiřazeno do ${created.label}.` });
              }}
            />
          </div>
        )}

        {assigning && (
          <div className="absolute inset-x-0 top-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-20 overflow-y-auto bg-[#f2f2f7]">
            <AssignScreen
              state={state}
              now={now}
              onDone={() => setAssigning(false)}
              onAssign={(id, categoryIdValue) => {
                const next = assignCategory(state, id, categoryIdValue, now);
                commit(next);
                noteParentAssignment(next, [id], categoryIdValue);
              }}
              onSplit={(id, part1, category1, category2) => commit(splitTransaction(state, id, part1, category1, category2, now))}
              onAdd={(amount, categoryIdValue) => {
                const next = addCash(state, amount, categoryIdValue, now);
                commit(next);
                const added = next.transactions.find((row) => !state.transactions.some((item) => item.id === row.id));
                if (added) noteParentAssignment(next, [added.id], categoryIdValue);
              }}
              onEdit={setEditingId}
              onUndo={(id) => {
                setSubOffer(null);
                commit(updateTransaction(state, id, { category: null }, now));
              }}
              onCreate={(category, child, paymentId) => {
                const ids = paymentId ? [paymentId] : [];
                const next = assignCreatedCategory(state, ids, category, child, now);
                commit(next);
                if (paymentId) noteParentAssignment(next, [paymentId], child?.id ?? category.id);
              }}
              onReorder={(orderedIds) => commit(reorderCategories(state, orderedIds, now))}
            />
          </div>
        )}

        <PaymentSheet
          payment={editing}
          categories={state.settings.categories}
          onClose={() => setEditingId(null)}
          onCreate={(category, child, paymentId) => {
            const next = assignCreatedCategory(state, [paymentId], category, child, now);
            commit(next);
            noteParentAssignment(next, [paymentId], child?.id ?? category.id);
          }}
          onAddCategories={(created) => commit(addCategories(state, created, now))}
          onReorder={(orderedIds) => commit(reorderCategories(state, orderedIds, now))}
          onSplit={(id, secondAmount, category, note) => {
            commit(splitPayment(state, id, secondAmount, category, note, now));
          }}
          onSave={(id, patch) => {
            const next = updateTransaction(state, id, patch, now);
            commit(next);
            if (patch.category) noteParentAssignment(next, [id], patch.category);
          }}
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
    </FxProvider>
    </UpdateBusyProvider>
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
      className={`relative flex min-h-11 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[12px] leading-none font-medium whitespace-nowrap ${active ? "text-[#007AFF]" : "text-[#8e8e93]"}`}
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

