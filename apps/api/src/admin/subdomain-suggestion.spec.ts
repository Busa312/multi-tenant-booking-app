import { suggestSubdomain, suggestSubdomainScript } from "./subdomain-suggestion.js";

// R430
describe("the subdomain suggested for a salon", () => {
  it.each([
    ["Studio Nino", "studio-nino"],
    ["  Zen Spa & Wellness! ", "zen-spa-wellness"],
    ["Nino's Nails", "ninos-nails"],
    ["Éclair Café", "eclair-cafe"],
    ["სალონი ლილია", "saloni-lilia"],
    ["ბარბერშოპი ვაკე 24", "barbershopi-vake-24"],
    ["Студия Йога", "studiya-ioga"],
    ["Beauty სახლი", "beauty-sakhli"],
  ])("%p → %p", (name, subdomain) => {
    expect(suggestSubdomain(name)).toBe(subdomain);
  });

  it("suggests nothing when the name has nothing to use", () => {
    expect(suggestSubdomain("★ 美容 ★")).toBe("");
  });

  it("never ends in a hyphen when a long name is cut to 63 characters", () => {
    const suggested = suggestSubdomain("a".repeat(62) + " salon");
    expect(suggested).toBe("a".repeat(62));
  });

  it("works the same as the source the page is given", () => {
    const inPage = new Function(`"use strict"; ${suggestSubdomainScript}; return suggestSubdomain;`)() as typeof suggestSubdomain;
    expect(inPage("სალონი ლილია")).toBe("saloni-lilia");
  });
});
