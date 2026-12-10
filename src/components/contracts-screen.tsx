"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "./ui/button";
import { CONTRACT_TYPES, contractMatches, groupContracts, type ContractTypeId } from "@/lib/contracts";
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
  storage_path: string;
  file_name: string;
  content_type: string | null;
};

type Contract = {
  id: string;
  type: ContractType;
  title: string;
  created_at: string;
  finance_contract_files: ContractFile[];
  finance_contract_terms: Terms[];
};

type Deadline = { when: string; label: string; title: string };

export function ContractsScreen({ signedIn, active }: { signedIn: boolean; active: boolean }) {
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [kind, setKind] = useState<ContractType>("dum");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [editType, setEditType] = useState<ContractType>("dum");
  const [editTitle, setEditTitle] = useState("");

  const refresh = useCallback(async () => {
    const supabase = getSupabase();
    if (!supabase || !signedIn) {
      setContracts([]);
      return;
    }
    const { data, error } = await supabase
      .from("finance_contracts")
      .select("id,type,title,created_at,finance_contract_files(id,storage_path,file_name,content_type),finance_contract_terms(id,provider,contract_number,start_date,end_date,notice_period,cancel_deadline,premium_amount,premium_frequency,mortgage_balance,mortgage_rate,fixation_end,monthly_payment,notes,extracted_at)")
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

  async function upload(list: FileList | null) {
    const files = [...(list ?? [])];
    if (!files.length) return;
    const supabase = getSupabase();
    if (!supabase) return;
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const bad = files.find((file) => !isAllowed(file));
    if (bad) {
      setMessage("Nahraj fotku nebo PDF.");
      return;
    }
    setPending(true);
    setMessage("");
    const title = CONTRACT_TYPES.find((item) => item.id === kind)?.label ?? "Smlouva";
    const created = await supabase.from("finance_contracts").insert({ user_id: userId, type: kind, title }).select("id").single();
    if (created.error || !created.data) {
      setPending(false);
      setMessage("Smlouvu se nepodařilo založit.");
      return;
    }
    const contractId = created.data.id as string;
    const uploaded: string[] = [];
    for (const file of files) {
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
    await refresh();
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
    setEditId(null);
    await refresh();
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
    await refresh();
  }

  const deadlines = upcoming(contracts);
  const visible = contracts.filter((contract) => {
    const terms = latestTerms(contract.finance_contract_terms);
    return contractMatches(
      {
        type: contract.type,
        title: contract.title,
        provider: terms?.provider ?? null,
        contractNumber: terms?.contract_number ?? null,
      },
      query,
    );
  });
  const groups = groupContracts(visible);

  return (
    <div className="px-5 pt-[max(14px,env(safe-area-inset-top))] pb-10">
      <h1 className="mb-4 text-[34px] leading-none font-bold tracking-[-0.03em]">Smlouvy</h1>
      {!signedIn && <p className="text-[15px] text-[#8e8e93]">Nejdřív se přihlas. Smlouvy patří k tvému účtu.</p>}
      {signedIn && (
        <>
          <section className="surface mb-3 space-y-3 px-4 py-4">
            <p className="text-[15px] font-semibold">Nová smlouva</p>
            <div className="flex flex-wrap gap-2">
              {CONTRACT_TYPES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setKind(item.id)}
                  className={`rounded-full px-3 py-1.5 text-[14px] font-semibold ${kind === item.id ? "bg-[#007AFF] text-white" : "bg-[#f2f2f7] text-[#1c1c1e]"}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <label className="press block text-center text-[15px] font-semibold text-[#007AFF]">
              Vyfotit
              <input
                className="sr-only"
                type="file"
                accept="image/*"
                capture="environment"
                disabled={pending}
                onChange={(event) => {
                  void upload(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
            <label className="press block text-center text-[15px] font-semibold text-[#007AFF]">
              Vybrat soubory
              <input
                className="sr-only"
                type="file"
                accept="image/*,application/pdf"
                multiple
                disabled={pending}
                onChange={(event) => {
                  void upload(event.target.files);
                  event.target.value = "";
                }}
              />
            </label>
            <p className="text-[12px] leading-5 text-[#8e8e93]">Fotka nebo PDF. U jedné smlouvy jich může být víc.</p>
          </section>

          {deadlines.length > 0 && (
            <section className="surface mb-3 px-4 py-4">
              <h2 className="text-[17px] font-semibold">Blížící se termíny</h2>
              <ul className="mt-2 space-y-2">
                {deadlines.map((item) => (
                  <li key={`${item.title}-${item.label}-${item.when}`} className="flex justify-between gap-3 text-[14px]">
                    <span>{item.title} · {item.label}</span>
                    <span className="shrink-0 font-semibold">{formatYmd(item.when)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Hledat poskytovatele, název nebo číslo"
            aria-label="Hledat smlouvu"
            className="mb-3 h-11 w-full rounded-xl bg-white px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
          />

          {groups.length === 0 && (
            <p className="mb-3 text-[14px] text-[#8e8e93]">{query.trim() ? "Nic neodpovídá hledání." : "Zatím žádná smlouva."}</p>
          )}

          {groups.map((group) => (
            <section key={group.id} className="mb-4">
              <h2 className="mb-2 px-1 text-[13px] font-semibold tracking-wide text-[#8e8e93] uppercase">
                {group.label} · {group.items.length}
              </h2>
              {group.items.map((contract) => {
            const latest = latestTerms(contract.finance_contract_terms);
            const editing = editId === contract.id;
            return (
              <section key={contract.id} className="surface mb-3 px-4 py-4">
                {editing ? (
                  <div className="space-y-3">
                    <input
                      value={editTitle}
                      onChange={(event) => setEditTitle(event.target.value)}
                      aria-label="Název smlouvy"
                      className="h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
                    />
                    <div className="flex flex-wrap gap-2">
                      {CONTRACT_TYPES.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setEditType(item.id)}
                          className={`rounded-full px-3 py-1.5 text-[14px] font-semibold ${editType === item.id ? "bg-[#007AFF] text-white" : "bg-[#f2f2f7] text-[#1c1c1e]"}`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                    <Button type="button" className="w-full" onClick={() => void saveEdit(contract)}>
                      Uložit
                    </Button>
                    <Button type="button" variant="secondary" className="w-full" onClick={() => setEditId(null)}>
                      Zrušit
                    </Button>
                  </div>
                ) : (
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-[17px] font-semibold">{contract.title}</h3>
                    <p className="text-[13px] text-[#8e8e93]">{latest ? "Zpracováno" : "Čeká na zpracování"}</p>
                  </div>
                  <button
                    type="button"
                    className="text-[15px] font-semibold text-[#007AFF]"
                    onClick={() => {
                      setEditId(contract.id);
                      setEditType(contract.type);
                      setEditTitle(contract.title);
                      setConfirmId(null);
                    }}
                  >
                    Upravit
                  </button>
                </div>
                )}
                <ul className="mt-2 space-y-1">
                  {contract.finance_contract_files.map((file) => (
                    <li key={file.id}>
                      <button type="button" className="text-[14px] font-semibold text-[#007AFF]" onClick={() => void openFile(file.storage_path)}>
                        {file.file_name}
                      </button>
                    </li>
                  ))}
                </ul>
                {latest && <TermsView terms={latest} />}
                {confirmId === contract.id ? (
                  <div className="mt-3 space-y-2">
                    <p className="text-[13px] text-[#8e8e93]">Smazat tuhle smlouvu i soubory?</p>
                    <Button type="button" variant="destructive" className="w-full" onClick={() => void remove(contract)}>
                      Opravdu smazat
                    </Button>
                    <Button type="button" variant="secondary" className="w-full" onClick={() => setConfirmId(null)}>
                      Nechat být
                    </Button>
                  </div>
                ) : (
                  <Button type="button" variant="secondary" className="mt-3 w-full" onClick={() => setConfirmId(contract.id)}>
                    Smazat
                  </Button>
                )}
              </section>
            );
              })}
            </section>
          ))}
          {message && <p className="text-[13px] text-[#8e8e93]">{message}</p>}
        </>
      )}
    </div>
  );
}

function TermsView({ terms }: { terms: Terms }) {
  const lines = [
    ["Poskytovatel", terms.provider],
    ["Číslo smlouvy", terms.contract_number],
    ["Začátek", terms.start_date && formatYmd(terms.start_date)],
    ["Výročí nebo konec", terms.end_date && formatYmd(terms.end_date)],
    ["Výpovědní lhůta", terms.notice_period],
    ["Poslední den výpovědi", terms.cancel_deadline && formatYmd(terms.cancel_deadline)],
    ["Pojistné", terms.premium_amount != null ? `${terms.premium_amount} ${terms.premium_frequency ?? ""}`.trim() : null],
    ["Zůstatek hypotéky", terms.mortgage_balance != null ? `${terms.mortgage_balance} Kč` : null],
    ["Sazba", terms.mortgage_rate != null ? `${terms.mortgage_rate} %` : null],
    ["Konec fixace", terms.fixation_end && formatYmd(terms.fixation_end)],
    ["Splátka", terms.monthly_payment != null ? `${terms.monthly_payment} Kč` : null],
    ["Poznámka", terms.notes],
  ].filter((line): line is [string, string] => Boolean(line[1]));
  return (
    <dl className="mt-3 space-y-1">
      {lines.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-3 text-[14px]">
          <dt className="text-[#8e8e93]">{label}</dt>
          <dd className="text-right">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function latestTerms(rows: Terms[]): Terms | null {
  return [...rows].sort((a, b) => b.extracted_at.localeCompare(a.extracted_at))[0] ?? null;
}

function upcoming(contracts: Contract[]): Deadline[] {
  const items: Deadline[] = [];
  for (const contract of contracts) {
    const terms = latestTerms(contract.finance_contract_terms);
    if (!terms) continue;
    if (terms.cancel_deadline) items.push({ when: terms.cancel_deadline, label: "výpověď", title: contract.title });
    if (terms.end_date) items.push({ when: terms.end_date, label: "konec", title: contract.title });
    if (terms.fixation_end) items.push({ when: terms.fixation_end, label: "konec fixace", title: contract.title });
  }
  return items.sort((a, b) => a.when.localeCompare(b.when));
}

function isAllowed(file: File): boolean {
  if (file.type.startsWith("image/") || file.type === "application/pdf") return true;
  return /\.(jpe?g|png|heic|webp|pdf)$/i.test(file.name);
}

function formatYmd(ymd: string): string {
  const [year, month, day] = ymd.slice(0, 10).split("-");
  return `${Number(day)}. ${Number(month)}. ${year}`;
}
