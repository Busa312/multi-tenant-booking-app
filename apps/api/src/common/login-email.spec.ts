import { normalizeLoginEmail } from "./login-email.js";

// R710
describe("normalizeLoginEmail", () => {
  it("ignores capitals and the spaces around the address", () => {
    expect(normalizeLoginEmail("  Nino@Example.GE ")).toBe("nino@example.ge");
  });

  it.each([undefined, null, 42, {}])("is empty for %p", (value) => {
    expect(normalizeLoginEmail(value)).toBe("");
  });
});
