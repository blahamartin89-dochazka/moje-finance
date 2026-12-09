"use client";

import { useState, type FormEvent } from "react";
import { PASSWORD_RESET_REDIRECT } from "@/lib/password";
import { getSupabase } from "@/lib/supabase";

const ERRORS: Array<[RegExp, string]> = [
  [/invalid login credentials/i, "Špatný e-mail nebo heslo."],
  [/email not confirmed/i, "E-mail ještě není potvrzený."],
  [/rate limit|too many|429/i, "Příliš mnoho pokusů. Zkus to za chvíli."],
  [/fetch|network|load failed/i, "Nejsi online. Zkus to, až bude připojení."],
  [/invalid email|unable to validate email/i, "Neplatný e-mail."],
];

function authMessage(error: unknown, fallback = "Přihlášení se nepovedlo. Zkus to znovu."): string {
  const text = error instanceof Error ? error.message : String(error ?? "");
  for (const [pattern, message] of ERRORS) {
    if (pattern.test(text)) return message;
  }
  return fallback;
}

export function AuthScreen({ onLocal, notice }: { onLocal: () => void; notice?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState(notice ?? "");
  const [pending, setPending] = useState(false);
  const [mode, setMode] = useState<"login" | "forgot" | "sent">("login");

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(trimmed)) {
      setMessage("Zadej platný e-mail.");
      return;
    }
    if (!password) {
      setMessage("Zadej heslo.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) {
      setMessage("Cloud není nastavený. Data zůstanou v telefonu.");
      return;
    }
    setPending(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({ email: trimmed, password });
    setPending(false);
    if (error) setMessage(authMessage(error));
  }

  async function sendReset(event: FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(trimmed)) {
      setMessage("Zadej platný e-mail.");
      return;
    }
    const supabase = getSupabase();
    if (!supabase) {
      setMessage("Cloud není nastavený. Data zůstanou v telefonu.");
      return;
    }
    setPending(true);
    setMessage("");
    const { error } = await supabase.auth.resetPasswordForEmail(trimmed, {
      redirectTo: PASSWORD_RESET_REDIRECT,
    });
    setPending(false);
    if (error) {
      setMessage(authMessage(error, "Odkaz se nepodařilo poslat. Zkus to znovu."));
      return;
    }
    setMode("sent");
  }

  return (
    <div className="min-h-dvh bg-[#e4e4e9] text-[#1c1c1e]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col justify-center bg-[#f2f2f7] px-5 py-10">
        {mode === "sent" ? (
          <div className="surface px-5 py-6" role="status">
            <h1 className="text-[28px] leading-none font-bold tracking-[-0.03em]">Moje finance</h1>
            <p className="mt-4 text-[15px] leading-6 text-[#1c1c1e]">Poslali jsme ti e-mail s odkazem</p>
            <button
              type="button"
              className="mt-5 text-[15px] font-semibold text-[#007AFF]"
              onClick={() => {
                setMode("login");
                setMessage("");
              }}
            >
              Zpět na přihlášení
            </button>
          </div>
        ) : mode === "forgot" ? (
          <form onSubmit={sendReset} className="surface px-5 py-6" autoComplete="on">
            <h1 className="text-[28px] leading-none font-bold tracking-[-0.03em]">Moje finance</h1>
            <p className="mt-4 text-[15px] leading-6 text-[#3a3a3c]">
              Pošleme ti e-mail s odkazem pro nové heslo.
            </p>
            <label className="mt-5 block text-[13px] font-medium text-[#8e8e93]" htmlFor="reset-email">
              E-mail
            </label>
            <input
              id="reset-email"
              name="email"
              type="email"
              autoComplete="username"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
            />
            {message && (
              <p className="mt-3 text-[14px] text-[#ff3b30]" role="status">
                {message}
              </p>
            )}
            <button
              type="submit"
              disabled={pending}
              className="mt-5 h-11 w-full rounded-full bg-[#007AFF] text-[15px] font-semibold text-white disabled:opacity-40"
            >
              {pending ? "Posílám…" : "Poslat odkaz"}
            </button>
            <button
              type="button"
              className="mt-4 text-[15px] font-semibold text-[#007AFF]"
              onClick={() => {
                setMode("login");
                setMessage("");
              }}
            >
              Zpět na přihlášení
            </button>
          </form>
        ) : (
          <form onSubmit={submit} className="surface px-5 py-6" autoComplete="on">
            <h1 className="text-[28px] leading-none font-bold tracking-[-0.03em]">Moje finance</h1>
            <p className="mt-2 text-[14px] text-[#8e8e93]">měsíční plán a výdaje</p>
            <p className="mt-4 text-[15px] leading-6 text-[#3a3a3c]">
              Stejný e-mail a heslo jako v docházce. Platby pak patří jen tvému účtu.
            </p>
            <label className="mt-5 block text-[13px] font-medium text-[#8e8e93]" htmlFor="login-email">
              E-mail
            </label>
            <input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              inputMode="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
            />
            <label className="mt-3 block text-[13px] font-medium text-[#8e8e93]" htmlFor="login-password">
              Heslo
            </label>
            <input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
            />
            <button
              type="button"
              className="mt-3 text-[15px] font-semibold text-[#007AFF]"
              onClick={() => {
                setMode("forgot");
                setMessage("");
              }}
            >
              Zapomenuté heslo?
            </button>
            {message && (
              <p className="mt-3 text-[14px] text-[#ff3b30]" role="status">
                {message}
              </p>
            )}
            <button
              type="submit"
              disabled={pending}
              className="mt-5 h-11 w-full rounded-full bg-[#007AFF] text-[15px] font-semibold text-white disabled:opacity-40"
            >
              {pending ? "Přihlašuji…" : "Přihlásit se"}
            </button>
          </form>
        )}
        <button type="button" className="mt-4 text-[15px] font-semibold text-[#007AFF]" onClick={onLocal}>
          Pokračovat bez účtu
        </button>
        <p className="mt-2 text-center text-[13px] leading-5 text-[#8e8e93]">
          Bez účtu zůstanou data jen v tomto telefonu.
        </p>
      </div>
    </div>
  );
}
