import { ACCOUNT_ERASE_AFTER_DAYS, erasableBefore, eraseAt, subdomainConfirmed } from "./account-deletion-rules";

// R660
describe("account deletion rules", () => {
  it("erases an account 30 days after it was deleted", () => {
    const deleted = new Date("2026-12-07T10:00:00Z");
    expect(ACCOUNT_ERASE_AFTER_DAYS).toBe(30);
    expect(eraseAt(deleted).toISOString()).toBe("2027-01-06T10:00:00.000Z");
  });

  it("finds as due exactly the accounts whose 30 days are up", () => {
    const now = new Date("2027-01-06T10:00:00Z");
    expect(erasableBefore(now).toISOString()).toBe("2026-12-07T10:00:00.000Z");
    expect(eraseAt(erasableBefore(now)).getTime()).toBe(now.getTime());
  });

  it("takes the subdomain however it was typed, and nothing else", () => {
    expect(subdomainConfirmed("salon", "salon")).toBe(true);
    expect(subdomainConfirmed("  Salon ", "salon")).toBe(true);
    expect(subdomainConfirmed("salon.book-it.ge", "salon")).toBe(true);
    expect(subdomainConfirmed("salons", "salon")).toBe(false);
    expect(subdomainConfirmed("", "salon")).toBe(false);
    expect(subdomainConfirmed(undefined, "salon")).toBe(false);
    expect(subdomainConfirmed(".salon", "salon")).toBe(false);
  });
});
