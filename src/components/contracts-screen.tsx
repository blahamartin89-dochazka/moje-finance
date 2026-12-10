"use client";

import { useCallback, useEffect, useState } from "react";
import { Car, Ellipsis, Flame, Heart, House, Landmark, Smartphone } from "lucide-react";
import { Button } from "./ui/button";
import {
  CONTRACT_TYPES,
  contractMatches,
  contractTypeLabel,
  groupContracts,
  shortenFileName,
  nearestDeadline,
  paymentFact,
  type ContractTypeId,
} from "@/lib/contracts";
import { getSupabase } from "@/lib/supabase";

type ContractType = ContractTypeId;

type Terms = {
  id: string;
  provider: string | null;
  contract_number: string | null;
  start_date: string | null;
  end_date: string | null;
  notice_period: string | null;
  cancel_deadline: string | null;
  premium_amount: number | null;
  premium_frequency: string | null;
  mortgage_balance: number | null;
  mortgage_rate: number | null;
  fixation_end: string | null;
  monthly_payment: number | null;
  notes: string | null;
  extracted_at: string;
};

type ContractFile = {
  id: string;
  contract_id?: string;
  storage_path: string;
  file_name: string;
  content_type: string | null;
  created_at?: string;
};

type Contract = {
  id: string;
  type: ContractType;
  title: string;
  created_at: string;
  finance_contract_files: ContractFile[];
  finance_contract_terms: Terms[];
};

const ICONS = {
  dum: House,
  auto: Car,
  zivot: Heart,
  hypoteka: Landmark,
  energie: Flame,
  telefon: Smartphone,
  jine: Ellipsis,
} as const;

export function ContractsScreen({ signedIn, active }: { signedIn: boolean; active: boolean }) {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [adding, setAdding] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [kind, setKind] = useState<ContractType>("dum");
  const [draftName, setDraftName] = useState("");
  const [draftFiles, setDraftFiles] = useState<File[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editType, setEditType] = useState<ContractType>("dum");
  const [editTitle, setEditTitle] = useState("");
  const [movingFile, setMovingFile] = useState<string | null>(null);
  const [moveTarget, setMoveTarget] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !signedIn) {
      setContracts([]);
      return;
    }
    const { data, error } = await supabase
      .from("finance_contracts")
      .select("id,type,title,created_at,finance_contract_files(id,storage_path,file_name,content_type,created_at),finance_contract_terms(id,provider,contract_number,start_date,end_date,notice_period,cancel_deadline,premium_amount,premium_frequency,mortgage_balance,mortgage_rate,fixation_end,monthly_payment,notes,extracted_at)")
      .order("created_at", { ascending: false });
    if (error || !data) {
      setMessage("Smlouvy se nepodařilo načíst.");
      return;
    }
    setContracts(data as Contract[]);
  }, [signedIn]);

  useEffect(() => {
    if (active) void refresh();
  }, [active, refresh]);

  const open = contracts.find((contract) => contract.id === openId) ?? null;

  async function createContract() {
    const supabase = getSupabase();
    if (!supabase) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const bad = draftFiles.find((file) => !isAllowed(file));
    if (bad) {
      setMessage("Nahraj fotku nebo PDF.");
      return;
    }
    setPending(true);
    setMessage("");
    const title = draftName.trim() || contractTypeLabel(kind);
    const created = await supabase.from("finance_contracts").insert({ user_id: userId, type: kind, title }).select("id").single();
    if (created.error || !created.data) {
      setPending(false);
      setMessage("Smlouvu se nepodařilo založit.");
      return;
    }
    const contractId = created.data.id as string;
    const uploaded: string[] = [];
    for (const file of draftFiles) {
      const fileId = crypto.randomUUID();
      const path = `${userId}/${contractId}/${fileId}`;
      const stored = await supabase.storage.from("finance-contracts").upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (stored.error) {
        if (uploaded.length) await supabase.storage.from("finance-contracts").remove(uploaded);
        await supabase.from("finance_contracts").delete().eq("id", contractId);
        setPending(false);
        setMessage("Soubor se nepodařilo nahrát.");
        return;
      }
      uploaded.push(path);
      const row = await supabase.from("finance_contract_files").insert({
        id: fileId,
        contract_id: contractId,
        user_id: userId,
        storage_path: path,
        file_name: file.name || "soubor",
        content_type: file.type || null,
      });
      if (row.error) {
        await supabase.storage.from("finance-contracts").remove(uploaded);
        await supabase.from("finance_contracts").delete().eq("id", contractId);
        setPending(false);
        setMessage("Soubor se nepodařilo uložit.");
        return;
      }
    }
    setPending(false);
    setAdding(false);
    setDraftFiles([]);
    setDraftName("");
    setStep(1);
    setOpenId(contractId);
    await refresh();
  }

  async function addFiles(contract: Contract, list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    const supabase = getSupabase();
    if (!supabase) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return;
    setPending(true);
    setMessage("");
    for (const file of files) {
      if (!isAllowed(file)) {
        setMessage("Nahraj fotku nebo PDF.");
        continue;
      }
      const fileId = crypto.randomUUID();
      const path = `${userId}/${contract.id}/${fileId}`;
      const stored = await supabase.storage.from("finance-contracts").upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (stored.error) {
        setMessage("Soubor se nepodařilo nahrát.");
        continue;
      }
      const row = await supabase.from("finance_contract_files").insert({
        id: fileId,
        contract_id: contract.id,
        user_id: userId,
        storage_path: path,
        file_name: file.name || "soubor",
        content_type: file.type || null,
      });
      if (row.error) {
        await supabase.storage.from("finance-contracts").remove([path]);
        setMessage("Soubor se nepodařilo uložit.");
      }
    }
    setPending(false);
    await refresh();
  }

  async function saveEdit(contract: Contract) {
    const title = editTitle.trim();
    if (!title) {
      setMessage("Název nesmí být prázdný.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) return;
    const saved = await supabase.from("finance_contracts").update({ type: editType, title }).eq("id", contract.id);
    if (saved.error) {
      setMessage("Úpravu se nepodařilo uložit.");
      return;
    }
    setEditing(false);
    await refresh();
  }

  async function moveFile(fileId: string, targetId: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    const moved = await supabase.from("finance_contract_files").update({ contract_id: targetId }).eq("id", fileId);
    if (moved.error) {
      setMessage("Soubor se nepodařilo přesunout.");
      return;
    }
    setMovingFile(null);
    setMoveTarget(null);
    await refresh();
  }

  async function downloadFile(path: string, name: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    setMessage("");
    const signed = await supabase.storage.from("finance-contracts").createSignedUrl(path, 120, { download: name });
    if (signed.error || !signed.data?.signedUrl) {
      setMessage("Soubor se nepodařilo stáhnout.");
      return;
    }
    try {
      const response = await fetch(signed.data.signedUrl);
      if (!response.ok) throw new Error("download");
      const blob = await response.blob();
      const file = new File([blob], name, { type: blob.type || "application/octet-stream" });
      const share = { files: [file], title: name };
      if (navigator.canShare?.(share)) {
        await navigator.share(share);
        return;
      }
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = name;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(href);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setMessage("Soubor se nepodařilo stáhnout.");
    }
  }

  async function openFile(path: string) {
    const supabase = getSupabase();
    if (!supabase) return;
    const signed = await supabase.storage.from("finance-contracts").createSignedUrl(path, 120);
    if (signed.error || !signed.data?.signedUrl) {
      setMessage("Soubor se nepodařilo otevřít.");
      return;
    }
    window.open(signed.data.signedUrl, "_blank", "noopener");
  }

  async function remove(contract: Contract) {
    const supabase = getSupabase();
    if (!supabase) return;
    const paths = contract.finance_contract_files.map((file) => file.storage_path);
    if (paths.length) await supabase.storage.from("finance-contracts").remove(paths);
    const deleted = await supabase.from("finance_contracts").delete().eq("id", contract.id);
    if (deleted.error) {
      setMessage("Smlouvu se nepodařilo smazat.");
      return;
    }
    setConfirmId(null);
    setOpenId(null);
    await refresh();
  }

  const visible = contracts.filter((contract) => {
    const terms = latestTerms(contract.finance_contract_terms);
    return contractMatches(
      { type: contract.type, title: contract.title, provider: terms?.provider ?? null, contractNumber: terms?.contract_number ?? null },
      query,
    );
  });
  const groups = groupContracts(visible);

  if (!signedIn) {
    return (
      <div className="px-5 pt-[max(16px,env(safe-area-inset-top))]">
        <h1 className="text-[34px] font-bold tracking-[-0.03em]">Smlouvy</h1>
        <p className="mt-3 text-[15px] text-[#8e8e93]">Nejdřív se přihlas. Smlouvy patří k tvému účtu.</p>
      </div>
    );
  }

  if (adding) {
    return (
      <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] pb-8">
        <button type="button" className="text-[15px] font-semibold text-[#007AFF]" onClick={() => (step === 1 ? setAdding(false) : setStep((step - 1) as 1 | 2))}>
          Zpět
        </button>
        {step === 1 && (
          <>
            <h1 className="mt-3 text-[28px] font-bold tracking-[-0.03em]">Jaká smlouva?</h1>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {CONTRACT_TYPES.map((item) => {
                const Icon = ICONS[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setKind(item.id);
                      setStep(2);
                    }}
                    className="surface flex min-h-[104px] flex-col items-start justify-between px-4 py-4 text-left"
                  >
                    <Icon size={22} />
                    <span className="text-[16px] font-semibold">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="mt-3 text-[28px] font-bold tracking-[-0.03em]">Jak se jmenuje?</h1>
            <p className="mt-2 text-[14px] text-[#8e8e93]">Nemusíš nic psát. Třeba „ČEZ elektřina Sonov“.</p>
            <input
              value={draftName}
              onChange={(event) => setDraftName(event.target.value)}
              aria-label="Název smlouvy"
              placeholder="Název, volitelně"
              className="mt-4 h-12 w-full rounded-2xl bg-white px-4 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
            />
            <Button type="button" className="mt-4 w-full" onClick={() => setStep(3)}>
              Pokračovat
            </Button>
          </>
        )}
        {step === 3 && (
          <>
            <h1 className="mt-3 text-[28px] font-bold tracking-[-0.03em]">Soubory</h1>
            <p className="mt-2 line-clamp-2 break-words text-[14px] text-[#8e8e93]">{draftName.trim() || contractTypeLabel(kind)}</p>
            <label className="surface mt-4 block px-4 py-4 text-center text-[16px] font-semibold">
              Vyfotit
              <input className="sr-only" type="file" accept="image/*" capture="environment" onChange={(event) => addDraft(event.target.files)} />
            </label>
            <label className="surface mt-3 block px-4 py-4 text-center text-[16px] font-semibold">
              Vybrat soubory
              <input className="sr-only" type="file" accept="image/*,application/pdf" multiple onChange={(event) => addDraft(event.target.files)} />
            </label>
            <ul className="mt-3 space-y-1 text-[14px] text-[#3a3a3c]">
              {draftFiles.map((file) => (
                <li key={`${file.name}-${file.size}`} className="line-clamp-2 min-w-0 break-all" title={file.name}>
                  {shortenFileName(file.name)}
                </li>
              ))}
            </ul>
            <Button type="button" className="mt-4 w-full" disabled={pending} onClick={() => void createContract()}>
              {pending ? "Ukládám…" : "Uložit smlouvu"}
            </Button>
          </>
        )}
        {message && <p className="mt-3 text-[13px] text-[#8e8e93]">{message}</p>}
      </div>
    );

    function addDraft(list: FileList | null) {
      const next = [...(list ?? [])];
      if (next.length) setDraftFiles((current) => [...current, ...next]);
    }
  }

  if (open) {
    const terms = latestTerms(open.finance_contract_terms);
    const others = contracts.filter((contract) => contract.id !== open.id);
    return (
      <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] pb-10">
        <button type="button" className="text-[15px] font-semibold text-[#007AFF]" onClick={() => { setOpenId(null); setEditing(false); setMovingFile(null); }}>
          Zpět
        </button>
        <h1 className="mt-3 line-clamp-2 break-words text-[28px] font-bold tracking-[-0.03em]">{cardName(open)}</h1>
        <p className="mt-1 text-[14px] text-[#8e8e93]">{terms ? contractTypeLabel(open.type) : processingText(open)}</p>

        {editing ? (
          <div className="mt-4 space-y-3">
            <input
              value={editTitle}
              onChange={(event) => setEditTitle(event.target.value)}
              aria-label="Název smlouvy"
              className="h-11 w-full rounded-xl bg-white px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
            />
            <div className="flex flex-wrap gap-2">
              {CONTRACT_TYPES.map((item) => (
                <button key={item.id} type="button" onClick={() => setEditType(item.id)} className={`rounded-full px-3 py-1.5 text-[14px] font-semibold ${editType === item.id ? "bg-[#007AFF] text-white" : "bg-white text-[#1c1c1e]"}`}>
                  {item.label}
                </button>
              ))}
            </div>
            <Button type="button" className="w-full" onClick={() => void saveEdit(open)}>Uložit</Button>
            <Button type="button" variant="secondary" className="w-full" onClick={() => setEditing(false)}>Zrušit</Button>
          </div>
        ) : (
          <button
            type="button"
            className="mt-3 text-[15px] font-semibold text-[#007AFF]"
            onClick={() => {
              setEditing(true);
              setEditType(isType(open.type) ? open.type : "jine");
              setEditTitle(open.title);
            }}
          >
            Upravit
          </button>
        )}

        {terms && (
          <dl className="surface mt-4 space-y-2 px-4 py-4">
            {termLines(terms).map(([label, value]) => (
              <div key={label}>
                <dt className="text-[12px] text-[#8e8e93]">{label}</dt>
                <dd className="text-[16px] whitespace-pre-wrap break-words">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <h2 className="mt-5 text-[13px] font-semibold tracking-wide text-[#8e8e93] uppercase">Soubory</h2>
        <ul className="mt-2 space-y-2">
          {open.finance_contract_files.map((file) => (
            <li key={file.id} className="surface min-w-0 px-4 py-3">
              <button type="button" className="block w-full min-w-0 text-left text-[15px] font-semibold text-[#007AFF]" onClick={() => void openFile(file.storage_path)} title={file.file_name}>
                <span className="line-clamp-2 break-all">{shortenFileName(file.file_name)}</span>
              </button>
              <div className="mt-2 flex gap-4">
                <button type="button" className="text-[14px] font-semibold text-[#007AFF]" onClick={() => void downloadFile(file.storage_path, file.file_name)}>
                  Stáhnout
                </button>
                <button type="button" className="text-[14px] font-semibold text-[#8e8e93]" onClick={() => { setMovingFile(file.id); setMoveTarget(null); }}>
                  Přesunout
                </button>
              </div>
            </li>
          ))}
        </ul>
        <label className="mt-3 block text-center text-[15px] font-semibold text-[#007AFF]">
          Přidat soubor
          <input className="sr-only" type="file" accept="image/*,application/pdf" capture="environment" multiple disabled={pending} onChange={(event) => { void addFiles(open, event.target.files); event.target.value = ""; }} />
        </label>

        {movingFile && (
          <div className="surface mt-3 space-y-2 px-4 py-4">
            <p className="line-clamp-2 break-all text-[15px] font-semibold">
              Přesunout {shortenFileName(open.finance_contract_files.find((file) => file.id === movingFile)?.file_name ?? "soubor")}
            </p>
            {others.length === 0 && <p className="text-[14px] text-[#8e8e93]">Není kam. Nejdřív přidej druhou smlouvu.</p>}
            {others.map((contract) => (
              <button key={contract.id} type="button" onClick={() => setMoveTarget(contract.id)} className={`block w-full min-w-0 rounded-xl px-3 py-2 text-left text-[15px] ${moveTarget === contract.id ? "bg-[#007AFF] text-white" : "bg-[#f2f2f7]"}`}>
                <span className="line-clamp-2 break-words">{cardName(contract)}</span>
              </button>
            ))}
            {moveTarget && (
              <Button type="button" className="w-full" onClick={() => void moveFile(movingFile, moveTarget)}>
                Přesunout
              </Button>
            )}
            <Button type="button" variant="secondary" className="w-full" onClick={() => setMovingFile(null)}>Zrušit</Button>
          </div>
        )}

        {confirmId === open.id ? (
          <div className="mt-6 space-y-2">
            <p className="text-[14px] text-[#8e8e93]">Smazat tuhle smlouvu i její soubory?</p>
            <Button type="button" variant="destructive" className="w-full" onClick={() => void remove(open)}>Opravdu smazat</Button>
            <Button type="button" variant="secondary" className="w-full" onClick={() => setConfirmId(null)}>Nechat být</Button>
          </div>
        ) : (
          <Button type="button" variant="secondary" className="mt-6 w-full" onClick={() => setConfirmId(open.id)}>Smazat</Button>
        )}
        {message && <p className="mt-3 text-[13px] text-[#8e8e93]">{message}</p>}
      </div>
    );
  }

  return (
    <div className="px-5 pt-[max(16px,env(safe-area-inset-top))] pb-10">
      <div className="mb-4 flex items-end justify-between gap-3">
        <h1 className="text-[34px] leading-none font-bold tracking-[-0.03em]">Smlouvy</h1>
        <button type="button" className="mb-1 text-[15px] font-semibold text-[#007AFF]" onClick={() => { setAdding(true); setStep(1); setDraftFiles([]); setDraftName(""); }}>
          + Přidat smlouvu
        </button>
      </div>
      <input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Hledat"
        aria-label="Hledat smlouvu"
        className="mb-4 h-11 w-full rounded-xl bg-white px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
      />
      {groups.length === 0 && <p className="text-[15px] text-[#8e8e93]">{query.trim() ? "Nic neodpovídá hledání." : "Zatím žádná smlouva."}</p>}
      {groups.map((group) => (
        <section key={group.id} className="mb-5">
          <h2 className="mb-2 line-clamp-2 break-words px-1 text-[13px] font-semibold tracking-wide text-[#8e8e93] uppercase">
            {group.label} · {group.items.length}
          </h2>
          <div className="space-y-2">
            {group.items.map((contract) => {
              const terms = latestTerms(contract.finance_contract_terms);
              const Icon = ICONS[isType(contract.type) ? contract.type : "jine"];
              const facts = [paymentFact(terms), nearestDeadline(terms)].filter(Boolean);
              return (
                <button key={contract.id} type="button" onClick={() => setOpenId(contract.id)} className="surface flex w-full min-w-0 items-center gap-3 overflow-hidden px-4 py-3 text-left">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#f2f2f7]">
                    <Icon size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 block break-words text-[17px] font-semibold">{cardName(contract)}</span>
                    <span className="mt-0.5 line-clamp-2 block break-words text-[13px] text-[#8e8e93]">
                      {terms ? facts.map((fact) => (typeof fact === "string" ? fact : `${fact?.label} ${formatYmd(fact?.when ?? "")}`)).join(" · ") || contractTypeLabel(contract.type) : processingText(contract)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      {message && <p className="text-[13px] text-[#8e8e93]">{message}</p>}
    </div>
  );
}

function processingText(contract: Contract): string {
  const stamps = [contract.created_at, ...contract.finance_contract_files.map((file) => file.created_at)].filter(
    (value): value is string => Boolean(value),
  );
  const newest = stamps.sort().at(-1);
  if (newest && Date.now() - Date.parse(newest) > 3 * 60 * 60 * 1000) return "Nepodařilo se zpracovat";
  return "Zpracovávám…";
}

function cardName(contract: Contract): string {
  const terms = latestTerms(contract.finance_contract_terms);
  return contract.title?.trim() || terms?.provider || contractTypeLabel(contract.type);
}

function latestTerms(rows: Terms[]): Terms | null {
  return [...(rows ?? [])].sort((a, b) => b.extracted_at.localeCompare(a.extracted_at))[0] ?? null;
}

function termLines(terms: Terms): Array<[string, string]> {
  const lines: Array<[string, string | null]> = [
    ["Dodavatel", terms.provider],
    ["Číslo smlouvy", terms.contract_number],
    ["Platba měsíčně", terms.monthly_payment != null ? `${formatAmount(terms.monthly_payment)}` : null],
    ["Pojistné", terms.premium_amount != null ? `${formatAmount(terms.premium_amount)}${terms.premium_frequency ? ` ${terms.premium_frequency}` : ""}` : null],
    ["Začátek", terms.start_date && formatYmd(terms.start_date)],
    ["Konec", terms.end_date && formatYmd(terms.end_date)],
    ["Fixace do", terms.fixation_end && formatYmd(terms.fixation_end)],
    ["Výpověď nejpozději", terms.cancel_deadline && formatYmd(terms.cancel_deadline)],
    ["Výpovědní lhůta", terms.notice_period],
    ["Zůstatek", terms.mortgage_balance != null ? formatAmount(terms.mortgage_balance) : null],
    ["Sazba", terms.mortgage_rate != null ? `${terms.mortgage_rate} %` : null],
    ["Poznámky", terms.notes],
  ];
  return lines.filter((line): line is [string, string] => Boolean(line[1]));
}

function isType(value: string): value is ContractType {
  return CONTRACT_TYPES.some((item) => item.id === value);
}

function isAllowed(file: File): boolean {
  if (file.type.startsWith("image/") || file.type === "application/pdf") return true;
  return /\.(jpe?g|png|heic|webp|pdf)$/i.test(file.name);
}

function formatYmd(ymd: string): string {
  const [year, month, day] = ymd.slice(0, 10).split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}

function formatAmount(value: number): string {
  return `${new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 0 }).format(value)} Kč`;
}
