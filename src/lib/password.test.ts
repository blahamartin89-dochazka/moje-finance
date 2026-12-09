import { describe, expect, it } from "vitest";
import {
  PASSWORD_MIN_LENGTH,
  PASSWORD_RESET_REDIRECT,
  isRecoveryHref,
  newPasswordMessage,
  passwordUpdateMessage,
} from "./password";

describe("new password", () => {
  it("requires the Supabase minimum and a matching confirmation", () => {
    expect(newPasswordMessage("a".repeat(PASSWORD_MIN_LENGTH - 1), "a".repeat(PASSWORD_MIN_LENGTH - 1))).toBe(
      "Heslo musí mít aspoň 8 znaků.",
    );
    expect(newPasswordMessage("abcdefgh", "abcdefgj")).toBe("Hesla se neshodují.");
    expect(newPasswordMessage("abcdefgh", "abcdefgh")).toBeNull();
  });

  it("translates the server length error", () => {
    expect(passwordUpdateMessage(new Error("Password should be at least 8 characters."))).toBe(
      "Heslo musí mít aspoň 8 znaků.",
    );
  });
});

describe("recovery link", () => {
  it("recognises recovery tokens in the hash or query", () => {
    expect(isRecoveryHref(`${PASSWORD_RESET_REDIRECT}#access_token=abc&type=recovery`)).toBe(true);
    expect(isRecoveryHref(`${PASSWORD_RESET_REDIRECT}?type=recovery&code=abc`)).toBe(true);
    expect(isRecoveryHref(`${PASSWORD_RESET_REDIRECT}#access_token=abc&type=signup`)).toBe(false);
    expect(PASSWORD_RESET_REDIRECT).toBe("https://blahamartin89-dochazka.github.io/moje-finance/");
  });
});
