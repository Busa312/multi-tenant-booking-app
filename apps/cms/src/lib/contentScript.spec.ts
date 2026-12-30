import { addsForeignLetters } from "./contentScript.js";

// R700: a language's form takes only that language's letters
describe("addsForeignLetters", () => {
  it.each([
    ["en", "Gel 2+1! 15₾ é"],
    ["ka", "გელი №1 — „ა“ 😀"],
    ["ru", "ё-маникюр 5%"],
  ])("lets %s letters, digits and symbols through", (locale, text) => {
    expect(addsForeignLetters("", text, locale)).toBe(false);
  });

  it.each([
    ["en", "თმა"],
    ["en", "Маникюр"],
    ["ka", "SPA"],
    ["ru", "SPA"],
  ])("refuses other alphabets in %s: %s", (locale, text) => {
    expect(addsForeignLetters("", text, locale)).toBe(true);
  });

  it("lets text saved before the rule be edited, as long as none are added", () => {
    expect(addsForeignLetters("SPA თ", "SPA თმა", "ka")).toBe(false);
    expect(addsForeignLetters("SPA თ", "SP თ", "ka")).toBe(false);
    expect(addsForeignLetters("SPA თ", "SPAA თ", "ka")).toBe(true);
  });
});
