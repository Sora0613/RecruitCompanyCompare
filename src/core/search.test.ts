import { describe, expect, it } from "vitest";
import { createSearchIndex, searchCompanies, searchIndex } from "./search";
import { makeCompany } from "./test-helpers";
import { SEARCH_MAX_RESULTS } from "./constants";

const toyota = makeCompany({ edinetCode: "E1", name: "トヨタ自動車株式会社", nameKana: "トヨタジドウシャ", secCode: "7203" });
const toyotaTsusho = makeCompany({ edinetCode: "E2", name: "豊田通商株式会社", nameKana: "トヨタツウショウ", secCode: "8015" });
const sony = makeCompany({ edinetCode: "E3", name: "ソニーグループ株式会社", nameKana: "ソニーグループ", secCode: "6758" });
const noKana = makeCompany({ edinetCode: "E4", name: "ABC工業(株)", nameKana: null, secCode: null });
const all = [toyota, toyotaTsusho, sony, noKana];

describe("searchCompanies", () => {
  it("空・空白のみの入力は空配列", () => {
    expect(searchCompanies(all, "")).toEqual([]);
    expect(searchCompanies(all, "  　")).toEqual([]);
  });
  it("空の会社配列は空配列", () => {
    expect(searchCompanies([], "トヨタ")).toEqual([]);
  });
  it("ひらがな入力でカタカナの読みに当たる", () => {
    expect(searchCompanies(all, "そにー").map((c) => c.edinetCode)).toEqual(["E3"]);
  });
  it("株式会社の有無・(株)の有無を無視する", () => {
    expect(searchCompanies(all, "株式会社ソニー").map((c) => c.edinetCode)).toEqual(["E3"]);
    expect(searchCompanies(all, "abc工業").map((c) => c.edinetCode)).toEqual(["E4"]);
    expect(searchCompanies(all, "（株）ＡＢＣ").map((c) => c.edinetCode)).toEqual(["E4"]);
  });
  it("読みでも部分一致する（漢字社名に読みで当たる）", () => {
    expect(searchCompanies(all, "とよたつう").map((c) => c.edinetCode)).toEqual(["E2"]);
  });
  it("前方一致が部分一致より先に来る", () => {
    const a = makeCompany({ edinetCode: "A", name: "日本ソニー", nameKana: null });
    const b = makeCompany({ edinetCode: "B", name: "ソニーマーケット商会", nameKana: null });
    expect(searchCompanies([a, b], "ソニー").map((c) => c.edinetCode)).toEqual(["B", "A"]);
  });
  it("同順位は社名の短い順", () => {
    const a = makeCompany({ edinetCode: "A", name: "ソニーあああああ", nameKana: null });
    const b = makeCompany({ edinetCode: "B", name: "ソニーあ", nameKana: null });
    expect(searchCompanies([a, b], "ソニー").map((c) => c.edinetCode)).toEqual(["B", "A"]);
  });
  it("数字のみは証券コードの前方一致", () => {
    expect(searchCompanies(all, "72").map((c) => c.edinetCode)).toEqual(["E1"]);
    expect(searchCompanies(all, "７２０３").map((c) => c.edinetCode)).toEqual(["E1"]);
    expect(searchCompanies(all, "203")).toEqual([]);
  });
  it("証券コードが null の会社は数字検索に当たらない", () => {
    expect(searchCompanies([noKana], "1")).toEqual([]);
  });
  it("最大20件（limit 指定可）", () => {
    const many = Array.from({ length: 30 }, (_, i) => makeCompany({ edinetCode: `E${i}`, name: `サンプル${i}` }));
    expect(SEARCH_MAX_RESULTS).toBe(20);
    expect(searchCompanies(many, "サンプル")).toHaveLength(20);
    expect(searchCompanies(many, "サンプル", 5)).toHaveLength(5);
  });
  it("一致なしは空配列", () => {
    expect(searchCompanies(all, "zzz")).toEqual([]);
  });
});

describe("searchIndex", () => {
  it("searchCompanies と同じ結果を返す", () => {
    const index = createSearchIndex(all);
    for (const q of ["トヨタ", "とよたつう", "72", "abc", "zzz", ""]) {
      expect(searchIndex(index, q).map((c) => c.edinetCode)).toEqual(searchCompanies(all, q).map((c) => c.edinetCode));
    }
  });
  it("limit 指定可", () => {
    const many = Array.from({ length: 30 }, (_, i) => makeCompany({ edinetCode: `E${i}`, name: `サンプル${i}` }));
    const index = createSearchIndex(many);
    expect(searchIndex(index, "サンプル")).toHaveLength(20);
    expect(searchIndex(index, "サンプル", 3)).toHaveLength(3);
  });
});
