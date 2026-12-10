"use client";

import { useEffect, useState } from "react";
import { Button } from "./ui/button";
import { getSupabase, readAppConfig } from "@/lib/supabase";

const ENDPOINT_PATH = "/functions/v1/finance-apple-pay";

export function IphoneLink({ signedIn }: { signedIn: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [lastUsedAt, setLastUsedAt] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { url, anonKey } = readAppConfig();
  const endpoint = url ? `${url.replace(/\/$/, "")}${ENDPOINT_PATH}` : "";

  useEffect(() => {
    if (!signedIn) return;
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from("finance_import_tokens")
      .select("created_at, last_used_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (cancelled || !data?.[0]) return;
        setCreatedAt(data[0].created_at);
        setLastUsedAt(data[0].last_used_at);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  async function rotate() {
    const supabase = getSupabase();
    if (!supabase) {
      setMessage("Cloud není nastavený.");
      return;
    }
    setPending(true);
    setMessage("");
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setPending(false);
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const plain = newToken();
    const tokenHash = await sha256Hex(plain);
    const removed = await supabase.from("finance_import_tokens").delete().eq("user_id", userId);
    if (removed.error) {
      setPending(false);
      setMessage("Klíč se nepodařilo obnovit.");
      return;
    }
    const inserted = await supabase.from("finance_import_tokens").insert({ user_id: userId, token_hash: tokenHash });
    setPending(false);
    if (inserted.error) {
      setMessage("Klíč se nepodařilo uložit.");
      return;
    }
    setToken(plain);
    setCreatedAt(new Date().toISOString());
    setLastUsedAt(null);
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage("Zkopírováno.");
    } catch {
      setMessage("Zkopíruj text ručně.");
    }
  }

  return (
    <section className="surface space-y-3 px-4 py-4">
      <p className="text-[15px] font-semibold text-[#1c1c1e]">Napojení iPhonu</p>
      <p className="text-[13px] leading-5 text-[#8e8e93]">
        Apple Pay kartou Trading 212 se zapíše samo. Platby kartami ČSOB *2598 a *8873 sem nepatří, ty přijdou později z e-mailu.
      </p>
      {signedIn ? (
        <Button
          type="button"
          className="w-full"
          disabled={pending}
          onClick={() => {
            if (createdAt && !confirm) {
              setConfirm(true);
              return;
            }
            setConfirm(false);
            void rotate();
          }}
        >
          {pending ? "Připravuji…" : confirm ? "Starý klíč přestane fungovat. Obnovit?" : createdAt ? "Obnovit klíč" : "Vytvořit klíč"}
        </Button>
      ) : (
        <p className="text-[13px] leading-5 text-[#8e8e93]">Nejdřív se přihlas. Klíč patří k tvému účtu.</p>
      )}
      {createdAt && !token && (
        <p className="text-[13px] leading-5 text-[#8e8e93]">
          Klíč už v telefonu je{lastUsedAt ? " a zkratka se ozvala" : ""}. Tady ho znovu neukážeme. Obnovením se starý klíč zruší.
        </p>
      )}
      {token && (
        <div className="space-y-2">
          <p className="text-[13px] leading-5 text-[#1c1c1e]">
            Tohle je klíč. Ulož si ho do zkratky, podruhé ho neuvidíš.
          </p>
          <p className="break-all rounded-xl bg-[#f2f2f7] px-3 py-2 font-mono text-[13px] text-[#1c1c1e]">{token}</p>
          <Button type="button" variant="secondary" className="w-full" onClick={() => void copy(token)}>
            Zkopírovat klíč
          </Button>
        </div>
      )}
      <ol className="list-decimal space-y-2 pl-4 text-[13px] leading-5 text-[#3a3a3c]">
        <li>Otevři Zkratky → Automatizace → plus → Vytvořit osobní automatizaci.</li>
        <li>Vyber Peněženka → Při klepnutí kartou.</li>
        <li>Zaškrtni jen kartu Trading 212. Karty ČSOB končící 2598 a 8873 nech vypnuté.</li>
        <li>Vypni Zeptat se před spuštěním, ať zkratka běží sama. Klepni na Další.</li>
        <li>Přidej akci Získat obsah adresy URL. Metoda POST. Tělo požadavku JSON.</li>
        <li>
          Adresa URL: <span className="break-all font-mono">{endpoint || "adresa cloudu"}</span>
          {endpoint && (
            <button type="button" className="ml-2 font-semibold text-[#007AFF]" onClick={() => void copy(endpoint)}>
              Kopírovat
            </button>
          )}
        </li>
        <li>
          Hlavička <span className="font-mono">Authorization</span> s hodnotou <span className="font-mono">Bearer </span>
          a vlepeným klíčem. Druhá hlavička <span className="font-mono">apikey</span> s veřejným klíčem z této aplikace.
          {anonKey && (
            <button type="button" className="ml-2 font-semibold text-[#007AFF]" onClick={() => void copy(anonKey)}>
              Kopírovat apikey
            </button>
          )}
        </li>
        <li>
          Do JSON dej klíče ze vstupu automatizace: <span className="font-mono">amount</span> ← Částka,{" "}
          <span className="font-mono">merchant</span> ← Obchodník, <span className="font-mono">card</span> ← Karta.{" "}
          <span className="font-mono">name</span> ← Název a <span className="font-mono">timestamp</span> ← Datum jsou volitelné.
        </li>
      </ol>
      {message && <p className="text-[13px] text-[#8e8e93]">{message}</p>}
      <AgentToken signedIn={signedIn} />
    </section>
  );
}

function AgentToken({ signedIn }: { signedIn: boolean }) {
  const [token, setToken] = useState<string | null>(null);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    if (!signedIn) return;
    const supabase = getSupabase();
    if (!supabase) return;
    let cancelled = false;
    void supabase
      .from("finance_agent_tokens")
      .select("created_at")
      .order("created_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (cancelled || !data?.[0]) return;
        setCreatedAt(data[0].created_at);
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn]);

  async function rotate() {
    const supabase = getSupabase();
    if (!supabase) return;
    setPending(true);
    setMessage("");
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) {
      setPending(false);
      setMessage("Nejdřív se přihlas.");
      return;
    }
    const plain = newToken();
    const tokenHash = await sha256Hex(plain);
    const removed = await supabase.from("finance_agent_tokens").delete().eq("user_id", userId);
    if (removed.error) {
      setPending(false);
      setMessage("Klíč pro smlouvy se nepodařilo obnovit.");
      return;
    }
    const inserted = await supabase.from("finance_agent_tokens").insert({ user_id: userId, token_hash: tokenHash });
    setPending(false);
    if (inserted.error) {
      setMessage("Klíč pro smlouvy se nepodařilo uložit.");
      return;
    }
    setToken(plain);
    setCreatedAt(new Date().toISOString());
  }

  if (!signedIn) return null;

  return (
    <div className="space-y-2 border-t border-black/[0.06] pt-3">
      <p className="text-[14px] font-semibold text-[#1c1c1e]">Klíč pro smlouvy</p>
      <p className="text-[13px] leading-5 text-[#8e8e93]">
        Tenhle klíč je jen pro asistenta, který čte smlouvy. Apple Pay ho nepoužívá.
      </p>
      <Button
        type="button"
        variant="secondary"
        className="w-full"
        disabled={pending}
        onClick={() => {
          if (createdAt && !confirm) {
            setConfirm(true);
            return;
          }
          setConfirm(false);
          void rotate();
        }}
      >
        {pending ? "Připravuji…" : confirm ? "Starý klíč přestane fungovat. Obnovit?" : createdAt ? "Obnovit klíč pro smlouvy" : "Vytvořit klíč pro smlouvy"}
      </Button>
      {createdAt && !token && (
        <p className="text-[13px] leading-5 text-[#8e8e93]">Klíč pro smlouvy už existuje. Obnovením se starý zruší.</p>
      )}
      {token && (
        <>
          <p className="break-all rounded-xl bg-[#f2f2f7] px-3 py-2 font-mono text-[13px]">{token}</p>
          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={() => void navigator.clipboard.writeText(token).then(() => setMessage("Zkopírováno.")).catch(() => setMessage("Zkopíruj text ručně."))}
          >
            Zkopírovat klíč pro smlouvy
          </Button>
        </>
      )}
      {message && <p className="text-[13px] text-[#8e8e93]">{message}</p>}
    </div>
  );
}

function newToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/g, "");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
