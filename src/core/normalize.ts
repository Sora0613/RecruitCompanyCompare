/** 検索用の正規化。NFKC → 法人格除去 → 空白除去 → カタカナをひらがな → 小文字化 */
const CORPORATE_FORMS = ["株式会社", "(株)", "（株）", "㈱", "有限会社"];

export function normalizeForSearch(s: string): string {
  let r = s.normalize("NFKC");
  // NFKC で「㈱」は「(株)」、全角括弧は半角になる。念のため元の表記も除去対象に含めている
  for (const form of CORPORATE_FORMS) {
    r = r.split(form.normalize("NFKC")).join("");
  }
  r = r.replace(/\s+/g, "");
  r = r.replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60));
  return r.toLowerCase();
}
