/** Same Auth project as docházka, which requires 8 characters. */
export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_RESET_REDIRECT = "https://blahamartin89-dochazka.github.io/moje-finance/";

export function newPasswordMessage(password: string, confirm: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `Heslo musí mít aspoň ${PASSWORD_MIN_LENGTH} znaků.`;
  }
  if (password !== confirm) return "Hesla se neshodují.";
  return null;
}

export function passwordUpdateMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error ?? "");
  const atLeast = text.match(/at least (\d+)/i);
  if (atLeast) return `Heslo musí mít aspoň ${atLeast[1]} znaků.`;
  if (/weak_password|password should be|pwned|leaked/i.test(text)) {
    return "Heslo je moc slabé. Zvol delší a méně obvyklé.";
  }
  if (/same password|should be different/i.test(text)) {
    return "Nové heslo musí být jiné než to staré.";
  }
  if (/session|jwt|not authenticated|auth session missing/i.test(text)) {
    return "Odkaz vypršel. Pošli si nový e-mail z přihlášení.";
  }
  if (/fetch|network|load failed/i.test(text)) {
    return "Nejsi online. Zkus to, až bude připojení.";
  }
  return "Heslo se nepodařilo uložit. Zkus to znovu.";
}

const RECOVERY_FLAG = "mojeFinance.recovery";

export function isRecoveryHref(href: string): boolean {
  try {
    const url = new URL(href);
    const hash = new URLSearchParams(url.hash.startsWith("#") ? url.hash.slice(1) : url.hash);
    return url.searchParams.get("type") === "recovery" || hash.get("type") === "recovery";
  } catch {
    return false;
  }
}

export function recoveryPending(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (isRecoveryHref(window.location.href)) {
      window.sessionStorage.setItem(RECOVERY_FLAG, "1");
      return true;
    }
    return window.sessionStorage.getItem(RECOVERY_FLAG) === "1";
  } catch {
    return isRecoveryHref(window.location.href);
  }
}

export function clearRecoveryPending(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(RECOVERY_FLAG);
  } catch {
    // Private mode can block sessionStorage.
  }
}
