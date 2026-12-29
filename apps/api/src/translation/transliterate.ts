import { languageOf } from "./text-script.js";

// R700: people's names are spelled in the other alphabet, not translated — a
// translator turns some names into words, and staff names needn't leave the
// platform for this. Rules cover most names; the ones Latin letters can't
// decide (k = კ or ქ, t = თ or ტ, p = პ or ფ) are listed below.

/** Letters, or groups of them, to their spelling; a key ending in "$" counts only at the end of a word. */
type Table = Readonly<Record<string, string>>;

/** Georgia's national romanization, without its apostrophes. */
const KA_TO_EN: Table = {
  ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t", ი: "i", კ: "k", ლ: "l",
  მ: "m", ნ: "n", ო: "o", პ: "p", ჟ: "zh", რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "p", ქ: "k",
  ღ: "gh", ყ: "q", შ: "sh", ჩ: "ch", ც: "ts", ძ: "dz", წ: "ts", ჭ: "ch", ხ: "kh", ჯ: "j", ჰ: "h",
};

const KA_TO_RU: Table = {
  აია: "айя",
  ა: "а", ბ: "б", გ: "г", დ: "д", ე: "е", ვ: "в", ზ: "з", თ: "т", ი: "и", კ: "к", ლ: "л",
  მ: "м", ნ: "н", ო: "о", პ: "п", ჟ: "ж", რ: "р", ს: "с", ტ: "т", უ: "у", ფ: "ф", ქ: "к",
  ღ: "г", ყ: "к", შ: "ш", ჩ: "ч", ც: "ц", ძ: "дз", წ: "ц", ჭ: "ч", ხ: "х", ჯ: "дж", ჰ: "х",
  ია$: "ия",
};

const EN_TO_KA: Table = {
  shch: "შჩ", sh: "შ", ch: "ჩ", zh: "ჟ", gh: "ღ", kh: "ხ", ts: "ც", dz: "ძ", ph: "ფ", th: "თ", ck: "კ",
  ee: "ი", oo: "უ",
  a: "ა", b: "ბ", c: "კ", d: "დ", e: "ე", f: "ფ", g: "გ", h: "ჰ", i: "ი", j: "ჯ", k: "კ", l: "ლ",
  m: "მ", n: "ნ", o: "ო", p: "პ", q: "ყ", r: "რ", s: "ს", t: "თ", u: "უ", v: "ვ", w: "ვ", x: "ქს",
  y: "ი", z: "ზ",
};

const EN_TO_RU: Table = {
  shch: "щ", sh: "ш", ch: "ч", zh: "ж", gh: "г", kh: "х", ts: "ц", dz: "дз", ph: "ф", th: "т", ck: "к",
  aia: "айя", aya: "айя", ia$: "ия", ya: "я", yu: "ю", yo: "ё", ee: "и", oo: "у",
  a: "а", b: "б", c: "к", d: "д", e: "е", f: "ф", g: "г", h: "х", i: "и", j: "дж", k: "к", l: "л",
  m: "м", n: "н", o: "о", p: "п", q: "к", r: "р", s: "с", t: "т", u: "у", v: "в", w: "в", x: "кс",
  y: "и", z: "з",
};

const RU_TO_KA: Table = {
  айя: "აია",
  а: "ა", б: "ბ", в: "ვ", г: "გ", д: "დ", е: "ე", ё: "იო", ж: "ჟ", з: "ზ", и: "ი", й: "ი", к: "კ",
  л: "ლ", м: "მ", н: "ნ", о: "ო", п: "პ", р: "რ", с: "ს", т: "თ", у: "უ", ф: "ფ", х: "ხ", ц: "ც",
  ч: "ჩ", ш: "შ", щ: "შჩ", ъ: "", ы: "ი", ь: "", э: "ე", ю: "იუ", я: "ია", дж: "ჯ", дз: "ძ", ия: "ია",
};

const RU_TO_EN: Table = {
  айя: "aia",
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z", и: "i", й: "y", к: "k",
  л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
  ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya", дж: "j", ия: "ia",
};

const TABLES: Readonly<Record<string, Table>> = {
  "ka>en": KA_TO_EN,
  "ka>ru": KA_TO_RU,
  "en>ka": EN_TO_KA,
  "en>ru": EN_TO_RU,
  "ru>ka": RU_TO_KA,
  "ru>en": RU_TO_EN,
};

/** Common first names the en>ka rules would misspell. */
const GEORGIAN_NAMES: Table = {
  albert: "ალბერტ", aleks: "ალექს", aleksandra: "ალექსანდრა", aleksandre: "ალექსანდრე", aleksi: "ალექსი",
  alexander: "ალექსანდრე", alexandra: "ალექსანდრა", alexandre: "ალექსანდრე", anastasia: "ანასტასია",
  artur: "არტურ", beka: "ბექა", christina: "ქრისტინა", david: "დავით", dimitri: "დიმიტრი", dmitri: "დმიტრი",
  ekaterina: "ეკატერინა", ekaterine: "ეკატერინე", ketato: "ქეთათო", ketevan: "ქეთევან", ketevani: "ქეთევანი",
  keti: "ქეთი", ketino: "ქეთინო", keto: "ქეთო", konstantine: "კონსტანტინე", kote: "კოტე", kristina: "ქრისტინა",
  kristine: "ქრისტინე", margarita: "მარგარიტა", marta: "მარტა", nata: "ნატა", natalia: "ნატალია", natali: "ნატალი",
  nato: "ნატო", nikita: "ნიკიტა", petre: "პეტრე", pikria: "ფიქრია", rita: "რიტა", robert: "რობერტ",
  sopho: "სოფო", sophia: "სოფია", sophie: "სოფი", sophiko: "სოფიკო", sopiko: "სოფიკო", sopio: "სოფიო", sopo: "სოფო",
  tariel: "ტარიელ", taso: "ტასო", tatiana: "ტატიანა", valentin: "ვალენტინ", valentina: "ვალენტინა",
  victor: "ვიქტორ", victoria: "ვიქტორია", viktor: "ვიქტორ", viktoria: "ვიქტორია",
};

/**
 * Letters outside the tables, in names from the neighbours (Azerbaijani,
 * Turkish, Ukrainian): each as the nearest one inside them. Other accents are
 * simply dropped (José → Jose).
 */
const NEAREST: Table = {
  ə: "a", ı: "i", ş: "sh", š: "sh", ç: "ch", č: "ch", ć: "ch", ž: "zh", ğ: "gh", ł: "l", đ: "d", ð: "d", þ: "th",
  ß: "ss", æ: "ae", œ: "oe", ø: "o",
  і: "и", ї: "и", є: "е", ґ: "г", ў: "у",
};

const LONGEST_KEY = 4;

const capitalized = (word: string): string => word.charAt(0).toLocaleUpperCase() + word.slice(1);

function inTableLetters(word: string): string {
  const near = [...word.toLocaleLowerCase()].map((letter) => NEAREST[letter] ?? letter).join("");
  // Only on Latin letters: in Russian, й and ё are letters of their own
  return near.normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1").normalize("NFC");
}

/** Null when a letter can't be spelled: half a name in each alphabet is worse than none. */
function spellWord(word: string, from: string, to: string, table: Table): string | null {
  const lower = inTableLetters(word);
  if (from === "en" && to === "ka") {
    const known = GEORGIAN_NAMES[lower];
    if (known) return known;
  }
  // Doubled Latin consonants are one sound in Georgian: Anna → ანა
  const letters = from === "en" && to === "ka" ? lower.replace(/([b-df-hj-np-tv-z])\1/g, "$1") : lower;

  let spelled = "";
  for (let at = 0; at < letters.length; ) {
    let length = Math.min(LONGEST_KEY, letters.length - at);
    const spellingOf = (size: number): string | undefined => {
      const piece = letters.slice(at, at + size);
      return (at + size === letters.length ? table[`${piece}$`] : undefined) ?? table[piece];
    };
    while (length > 1 && spellingOf(length) === undefined) length -= 1;
    const piece = letters.slice(at, at + length);
    const spelling = spellingOf(length);
    if (spelling === undefined) return null;
    // Russian writes an opening "e" as э: Elene → Элене
    const opensWithE = to === "ru" && at === 0 && (piece === "ე" || piece === "e");
    spelled += opensWithE ? "э" : spelling;
    at += length;
  }
  // Georgian has no capitals
  return to === "ka" ? spelled : capitalized(spelled);
}

/**
 * A person's name in another language's alphabet: "ნინო ბერიძე" → "Nino
 * Beridze". Null when it has a letter the tables can't spell.
 */
export function transliterateName(name: string, from: string, to: string): string | null {
  const written = languageOf(name, from);
  let isSpelled = true;
  const spelled = name.normalize("NFC").replace(/\p{L}+/gu, (word) => {
    // Word by word: one may already be in the other alphabet
    const alphabet = languageOf(word, written);
    if (alphabet === to) return word;
    const table = TABLES[`${alphabet}>${to}`];
    const result = table ? spellWord(word, alphabet, to, table) : null;
    if (result === null) isSpelled = false;
    return result ?? word;
  });
  return isSpelled ? spelled : null;
}
