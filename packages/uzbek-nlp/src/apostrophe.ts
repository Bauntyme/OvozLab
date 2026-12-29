export type ApostropheProfile = "unicode" | "ascii";

const APOSTROPHE_CLASS = "['’‘ʼʻ`´′ˈʹ]";
const OG_REGEX = new RegExp(`([OoGg])${APOSTROPHE_CLASS}`, "g");
const GLOTTAL_REGEX = new RegExp(`([A-Za-z])${APOSTROPHE_CLASS}(?=[A-Za-z])`, "g");

/**
 * O'zbekcha apostrof belgilarini (o', g', ma'no, ya'ni) yagona standartga keltiradi.
 * - "unicode": o‘ / g‘ (U+2018) va ’ (U+2019) — display va Hugging Face modellar uchun
 * - "ascii":   o' / g' va ' — Edge-TTS va ba'zi API dvigatellar uchun
 */
export function normalizeApostrophes(
  input: string,
  profile: ApostropheProfile = "unicode"
): string {
  const ogMark = profile === "unicode" ? "\u2018" : "'";
  const glottalMark = profile === "unicode" ? "\u2019" : "'";

  // Avval o‘ / g‘ harflarini normallashtiramiz
  let out = input.replace(OG_REGEX, (_match, letter: string) => `${letter}${ogMark}`);

  // Keyin qolgan ichki tutuq belgilarini (ya’ni, ma’no, san’at) normallashtiramiz
  out = out.replace(GLOTTAL_REGEX, (match, letter: string) => {
    if (letter === "o" || letter === "O" || letter === "g" || letter === "G") {
      return match;
    }
    return `${letter}${glottalMark}`;
  });

  // So'z oxiri/boshidagi oddiy qo'shtirnoqqa o'xshash belgilarni tozalash (lekin o'/g' ni saqlaymiz)
  return out.replace(/\u02BC|\u02BB|\u00B4|\u2032/g, glottalMark);
}
