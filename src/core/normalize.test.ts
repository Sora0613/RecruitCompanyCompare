import { describe, expect, it } from "vitest";
import { CORPORATE_FORMS, normalizeForSearch } from "./normalize";

describe("normalizeForSearch", () => {
  it("全角英数を半角にし小文字化する", () => {
    expect(normalizeForSearch("ＡＢＣ１２３")).toBe("abc123");
  });
  it("半角カタカナを全角にしてひらがなへ", () => {
    expect(normalizeForSearch("ﾄﾖﾀ")).toBe("とよた");
  });
  it("カタカナをひらがなにする", () => {
    expect(normalizeForSearch("トヨタ")).toBe("とよた");
  });
  it("長音記号は維持される", () => {
    expect(normalizeForSearch("ソニー")).toBe("そにー");
  });
  it.each([
    "株式会社トヨタ",
    "トヨタ株式会社",
    "(株)トヨタ",
    "（株）トヨタ",
    "㈱トヨタ",
    "有限会社トヨタ",
    "合同会社トヨタ",
    "(有)トヨタ",
    "（有）トヨタ",
    "(合)トヨタ",
  ])("法人格を除去する: %s", (s) => {
    expect(normalizeForSearch(s)).toBe("とよた");
  });
  it("空白（全角含む）を除去する", () => {
    expect(normalizeForSearch(" ト ヨ　タ ")).toBe("とよた");
  });
  it("空文字は空文字", () => {
    expect(normalizeForSearch("")).toBe("");
  });
  it("CORPORATE_FORMS は NFKC 済みで重複なし", () => {
    expect(new Set(CORPORATE_FORMS).size).toBe(CORPORATE_FORMS.length);
    for (const f of CORPORATE_FORMS) expect(f.normalize("NFKC")).toBe(f);
  });
});
