import { parseContactForm, resultUrl } from "./contact-form.js";

const FORM = { name: "Nino", business: "Vake Nails", phone: "+995 599 12 34 56", email: "nino@example.com", locale: "ru" };

// R580
describe("parseContactForm", () => {
  it("keeps a filled-in form, trimmed, with an empty message as null", () => {
    expect(parseContactForm({ ...FORM, name: "  Nino ", email: " nino@example.com ", message: " " })).toEqual({
      kind: "valid",
      data: { name: "Nino", business: "Vake Nails", phone: "+995 599 12 34 56", email: "nino@example.com", message: null, locale: "ru", termsVersion: null },
    });
  });

  it("needs only a name and an email: a business and a phone left empty are null", () => {
    for (const empty of ["", " ", undefined]) {
      expect(parseContactForm({ ...FORM, business: empty, phone: empty })).toMatchObject({
        kind: "valid",
        data: { name: "Nino", email: "nino@example.com", business: null, phone: null },
      });
    }
  });

  // R690
  it("keeps the version of the terms the page showed, and ignores anything that isn't one", () => {
    const valid = (termsVersion: unknown) => {
      const parsed = parseContactForm({ ...FORM, termsVersion });
      return parsed.kind === "valid" ? parsed.data.termsVersion : "refused";
    };
    expect(valid("2026-12-07")).toBe("2026-12-07");
    expect(valid(" 2026-12-07 ")).toBe("2026-12-07");
    expect(valid("yesterday")).toBeNull();
    expect(valid(undefined)).toBeNull();
  });

  it("treats a filled honeypot as a bot, whatever else is in the form", () => {
    expect(parseContactForm({ ...FORM, website: "http://spam.example" })).toEqual({ kind: "spam", locale: "ru" });
  });

  it("refuses a form missing what's required, or with a field that isn't one", () => {
    for (const body of [
      { ...FORM, name: "" },
      { ...FORM, business: "x".repeat(151) },
      { ...FORM, phone: "call me" },
      { ...FORM, email: "nino-at-example" },
      // R580: the email is required — the reply and the owner's account go to it
      { ...FORM, email: "" },
      { ...FORM, email: undefined },
      { ...FORM, message: "x".repeat(2001) },
      { ...FORM, name: "x".repeat(101) },
      null,
    ]) {
      expect(parseContactForm(body).kind).toBe("invalid");
    }
  });

  it("falls back to Georgian, the site's main language, for an unknown locale", () => {
    expect(parseContactForm({ ...FORM, locale: "de", name: "" })).toEqual({ kind: "invalid", locale: "ka" });
  });
});

describe("resultUrl", () => {
  it("sends the visitor back to the page in their own language", () => {
    expect(resultUrl("https://book-it.ge", "ka", "thanks")).toBe("https://book-it.ge/contact/thanks/");
    expect(resultUrl("https://book-it.ge/", "en", "sorry")).toBe("https://book-it.ge/en/contact/sorry/");
    expect(resultUrl("https://book-it.ge", "ru", "thanks")).toBe("https://book-it.ge/ru/contact/thanks/");
  });
});
