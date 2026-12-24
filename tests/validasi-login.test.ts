import { describe, expect, it } from "vitest";
import { fieldInvalidLogin, fieldInvalidSandi, kelasInputValidasi } from "@/lib/validasi-login";

function errorApi(code: string, details: unknown = null) {
  return Object.assign(new Error("Gagal"), { code, details });
}

describe("penandaan field tidak valid", () => {
  it("kredensial salah menyorot email dan password", () => {
    expect(fieldInvalidLogin(errorApi("INVALID_CREDENTIALS", { remainingAttempts: 4 }))).toBe("both");
  });

  it("error validasi hanya menyorot field yang ditolak", () => {
    expect(fieldInvalidLogin(errorApi("VALIDATION_ERROR", [{ path: "email", message: "Format email tidak valid." }]))).toBe(
      "email",
    );
    expect(fieldInvalidLogin(errorApi("VALIDATION_ERROR", [{ path: "password", message: "Wajib diisi." }]))).toBe(
      "password",
    );
    expect(
      fieldInvalidLogin(
        errorApi("VALIDATION_ERROR", [
          { path: "email", message: "Format email tidak valid." },
          { path: "password", message: "Password wajib diisi." },
        ]),
      ),
    ).toBe("both");
  });

  it("masalah akun tidak menyorot input", () => {
    expect(fieldInvalidLogin(errorApi("ACCOUNT_INACTIVE"))).toBeNull();
    expect(fieldInvalidLogin(errorApi("NOT_REGISTERED"))).toBeNull();
    expect(fieldInvalidLogin(errorApi("LOCKED_OUT"))).toBeNull();
    expect(fieldInvalidLogin(errorApi("INTERNAL_ERROR"))).toBeNull();
  });

  it("konfirmasi sandi tidak cocok menyorot field konfirmasi", () => {
    expect(fieldInvalidSandi(errorApi("PASSWORD_MISMATCH"))).toBe("konfirmasi");
    expect(fieldInvalidSandi(errorApi("VALIDATION_ERROR", [{ path: "newPassword", message: "Minimal 8 karakter." }]))).toBe(
      "baru",
    );
  });

  it("kelas input memakai gaya merah dari desain saat tidak valid", () => {
    expect(kelasInputValidasi(true)).toContain("border-danger");
    expect(kelasInputValidasi(false)).toContain("border-border");
    expect(kelasInputValidasi(false)).not.toContain("border-danger");
  });
});
