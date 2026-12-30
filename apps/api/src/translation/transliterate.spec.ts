import { languageOf } from "./text-script.js";
import { transliterateName } from "./transliterate.js";

// R700
describe("transliterateName", () => {
  it.each([
    ["ნინო ბერიძე", "ka", "en", "Nino Beridze"],
    ["შოთა კვარაცხელია", "ka", "en", "Shota Kvaratskhelia"],
    ["ნათია გურულია", "ka", "ru", "Натия Гурулия"],
    ["ელენე", "ka", "ru", "Элене"],
    ["მაია", "ka", "ru", "Майя"],
    ["Nino Beridze", "en", "ka", "ნინო ბერიძე"],
    ["Ketevan Kapanadze", "en", "ka", "ქეთევან კაპანაძე"],
    ["Anna", "en", "ka", "ანა"],
    ["Giorgi", "en", "ru", "Гиорги"],
    ["Тамара", "ru", "ka", "თამარა"],
    ["Юлия", "ru", "en", "Yulia"],
    // "ia" is ия only where the word ends
    ["მარიამ დიანიძე", "ka", "ru", "Мариам Дианидзе"],
    ["იაკობ", "ka", "ru", "Иакоб"],
    ["ია", "ka", "ru", "Ия"],
    ["Diana Gurulia", "en", "ru", "Диана Гурулия"],
    // Letters outside the tables, by their nearest one
    ["José", "en", "ka", "ჯოსე"],
    ["René", "en", "ru", "Рене"],
    ["Əli Həsənov", "en", "ka", "ალი ჰასანოვ"],
    ["Ayşe", "en", "ka", "აიშე"],
    ["Андрій", "ru", "en", "Andriy"],
    ["Алёна Йорк", "ru", "en", "Alyona York"],
    // One word already in the other alphabet stays as it is
    ["Nino ბერიძე", "ka", "en", "Nino Beridze"],
  ])("spells %s (%s) in %s as %s", (name, from, to, expected) => {
    expect(transliterateName(name, from, to)).toBe(expected);
  });

  it("keeps what isn't letters", () => {
    expect(transliterateName("ანა-მარია (2)", "ka", "en")).toBe("Ana-Maria (2)");
  });

  it("gives nothing rather than a name half in each alphabet", () => {
    expect(transliterateName("Νίκος", "en", "ka")).toBeNull();
    expect(transliterateName("Nino Νίκος", "en", "ru")).toBeNull();
  });

  it("goes by the letters, not by the language the name was filed under", () => {
    expect(transliterateName("ნინო", "en", "ru")).toBe("Нино");
    expect(transliterateName("Nino", "ka", "en")).toBe("Nino");
  });
});

describe("languageOf", () => {
  it("goes by most of the letters, and falls back when there are none", () => {
    expect(languageOf("SPA მასაჟი სახისთვის", "en")).toBe("ka");
    expect(languageOf("Маникюр", "en")).toBe("ru");
    expect(languageOf("Manicure", "ka")).toBe("en");
    expect(languageOf("24/7", "ka")).toBe("ka");
  });
});
