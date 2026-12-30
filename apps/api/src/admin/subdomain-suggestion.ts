/**
 * R430: a subdomain suggested from a salon's name, for the admin to keep or
 * change. Georgian and Russian names are spelled in Latin letters (Georgia's
 * national romanization, without its apostrophes), since most salons' are.
 * "" when nothing in the name can be used.
 *
 * The admin page is given this function as source (`suggestSubdomainScript`),
 * so it may use only its argument and what is inside it.
 */
export function suggestSubdomain(name: string): string {
  const latin: Record<string, string> = {
    ა: "a", ბ: "b", გ: "g", დ: "d", ე: "e", ვ: "v", ზ: "z", თ: "t", ი: "i", კ: "k", ლ: "l",
    მ: "m", ნ: "n", ო: "o", პ: "p", ჟ: "zh", რ: "r", ს: "s", ტ: "t", უ: "u", ფ: "p", ქ: "k",
    ღ: "gh", ყ: "q", შ: "sh", ჩ: "ch", ც: "ts", ძ: "dz", წ: "ts", ჭ: "ch", ხ: "kh", ჯ: "j", ჰ: "h",
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", к: "k", л: "l",
    м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts",
    ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
  };
  const spelled = Array.from(name.toLowerCase().normalize("NFKD").replace(/[\p{M}'’`]/gu, ""), (letter) => latin[letter] ?? letter).join("");
  return spelled
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 63)
    .replace(/-+$/, "");
}

export const suggestSubdomainScript = String(suggestSubdomain);
