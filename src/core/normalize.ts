/** 除去対象の法人格（NFKC 正規化後の形。「㈱」は NFKC で「(株)」になる） */
export const CORPORATE_FORMS: readonly string[] = [
  "株式会社",
  "(株)",
  "有限会社",
  "(有)",
  "合同会社",
  "(合)",
];

/** 検索用の正規化。NFKC → 法人格除去 → 空白除去 → カタカナをひらがな → 小文字化 */
export function normalizeForSearch(s: string): string {
  let r = s.normalize("NFKC");
  for (const form of CORPORATE_FORMS) {
    r = r.split(form).join("");
  }
  r = r.replace(/\s+/g, "");
  r = r.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  return r.toLowerCase();
}
