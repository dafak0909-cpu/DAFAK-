import { describe, expect, it } from "vitest";
import { validateAccountRegistration, validateBusinessName } from "./registration-validation";

const valid = {
  fullName: "محمد أحمد",
  businessName: "متجر النور",
  email: "merchant@example.com",
  phone: "+249 912 345 678",
  password: "secure-pass-123",
};

describe("business name validation", () => {
  it("trims valid names and accepts Arabic and English names", () => {
    expect(validateBusinessName("  متجر النور  ")).toBeNull();
    expect(validateBusinessName("  DAFAK Store  ")).toBeNull();
  });
  it("rejects empty, too-short and excessively long names", () => {
    expect(validateBusinessName("  ")).toMatch(/حرفين/);
    expect(validateBusinessName("أ")).toMatch(/حرفين/);
    expect(validateBusinessName("س".repeat(121))).toMatch(/120/);
  });
});

describe("account registration validation", () => {
  it("accepts a valid registration with an international phone number", () => {
    expect(validateAccountRegistration(valid)).toBeNull();
  });
  it("allows an omitted phone number", () => {
    expect(validateAccountRegistration({ ...valid, phone: "" })).toBeNull();
  });
  it("trims the email and rejects malformed or oversized addresses", () => {
    expect(validateAccountRegistration({ ...valid, email: " merchant@example.com " })).toBeNull();
    expect(validateAccountRegistration({ ...valid, email: "not-an-email" })).toMatch(/بريداً/);
    expect(validateAccountRegistration({ ...valid, email: "a".repeat(250) + "@b.com" })).toMatch(/بريداً/);
  });
  it("rejects invalid names and phone numbers", () => {
    expect(validateAccountRegistration({ ...valid, fullName: " " })).toMatch(/اسماً/);
    expect(validateAccountRegistration({ ...valid, phone: "abc123" })).toMatch(/الهاتف/);
    expect(validateAccountRegistration({ ...valid, phone: "123" })).toMatch(/الهاتف/);
  });
  it("enforces password length without exposing or transforming the password", () => {
    expect(validateAccountRegistration({ ...valid, password: "short" })).toMatch(/كلمة المرور/);
    expect(validateAccountRegistration({ ...valid, password: "p".repeat(129) })).toMatch(/كلمة المرور/);
    expect(validateAccountRegistration(valid)).toBeNull();
  });
});

describe("login credential validation", () => {
  it("accepts trimmed email and a non-empty password", async () => {
    const { validateLoginCredentials } = await import("./registration-validation");
    expect(validateLoginCredentials(" user@example.com ", "password")).toBeNull();
  });
  it("rejects malformed and oversized email addresses", async () => {
    const { validateLoginCredentials } = await import("./registration-validation");
    expect(validateLoginCredentials("bad-email", "password")).toMatch(/بريداً/);
    expect(validateLoginCredentials("a".repeat(250) + "@b.com", "password")).toMatch(/بريداً/);
  });
  it("rejects empty or excessively long passwords", async () => {
    const { validateLoginCredentials } = await import("./registration-validation");
    expect(validateLoginCredentials("user@example.com", "")).toMatch(/كلمة المرور/);
    expect(validateLoginCredentials("user@example.com", "p".repeat(129))).toMatch(/كلمة المرور/);
  });
});
