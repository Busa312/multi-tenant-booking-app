import { nameMatcher } from "./catalog-match.js";

const services = [
  { id: "s1", name: "მანიკური", nameI18n: { en: "Manicure", ru: "Маникюр" } },
  { id: "s2", name: "Gel  polish", nameI18n: null },
  { id: "s3", name: "Brows", nameI18n: { en: "Brows" } },
  { id: "s4", name: "Lashes", nameI18n: { en: "Brows" } },
];

// R650: a spreadsheet cell to one of the business's own things
describe("nameMatcher", () => {
  const match = nameMatcher(services, "service");

  it("finds a name in any of the business's languages, ignoring case and spacing", () => {
    expect(match("manicure")).toEqual({ item: services[0] });
    expect(match("მანიკური")).toEqual({ item: services[0] });
    expect(match(" маникюр ")).toEqual({ item: services[0] });
    expect(match("GEL POLISH")).toEqual({ item: services[1] });
  });

  it("refuses a name two things share rather than guess", () => {
    expect(match("Brows")).toEqual({ problem: { code: "ambiguous_service", values: { name: "Brows" } } });
  });

  it("says when nothing has the name", () => {
    expect(match("Massage")).toEqual({ problem: { code: "unknown_service", values: { name: "Massage" } } });
  });
});
