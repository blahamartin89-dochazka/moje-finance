"use client";

import { useState, type FormEvent } from "react";
import { newPasswordMessage, passwordUpdateMessage } from "@/lib/password";
import { getSupabase } from "@/lib/supabase";

export function NewPasswordScreen({ email, onDone }: { email: string | null; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = newPasswordMessage(password, confirm);
    if (problem) {
      setMessage(problem);
      return;
    }
    const supabase = getSupabase();
    if (!supabase) {
      setMessage("Cloud není nastavený. Data zůstanou v telefonu.");
      return;
    }
    setPending(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password });
    setPending(false);
    if (error) {
      setMessage(passwordUpdateMessage(error));
      return;
    }
    onDone();
  }

  return (
    <div className="min-h-dvh bg-[#e4e4e9] text-[#1c1c1e]">
      <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col justify-center bg-[#f2f2f7] px-5 py-10">
        <form onSubmit={submit} className="surface px-5 py-6" autoComplete="on">
          <h1 className="text-[28px] leading-none font-bold tracking-[-0.03em]">Nastav si nové heslo</h1>
          <p className="mt-2 text-[14px] text-[#8e8e93]">Aspoň 8 znaků. Pak zůstaneš přihlášený.</p>
          {email && (
            <input type="email" name="username" autoComplete="username" value={email} hidden readOnly />
          )}
          <label className="mt-5 block text-[13px] font-medium text-[#8e8e93]" htmlFor="new-password">
            Nové heslo
          </label>
          <input
            id="new-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1 h-11 w-full rounded-xl bg-[#f2f2f7] px-3 text-base outline-none ring-[#007AFF] focus-visible:ring-2"
          />
          <label className="mt-3 block text-[13px] font-medium text-[#8e8e93]" htmlFor="new-password-again">
            Nové heslo znovu
          </label>
          <input
            id="new-password-again"
            name="password2"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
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
            {pending ? "Ukládám…" : "Uložit heslo"}
          </button>
        </form>
      </div>
    </div>
  );
}
