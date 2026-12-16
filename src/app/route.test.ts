import { companyHash, listHash, parseHash } from "./route";

describe("parseHash", () => {
  it("空・#・#/ は検索", () => {
    for (const h of ["", "#", "#/"]) expect(parseHash(h)).toEqual({ name: "search" });
  });
  it("未知のパスは検索に倒す", () => {
    expect(parseHash("#/unknown")).toEqual({ name: "search" });
  });
  it("設定", () => {
    expect(parseHash("#/settings")).toEqual({ name: "settings" });
  });
  it("会社", () => {
    expect(parseHash("#/company/E12345")).toEqual({ name: "company", code: "E12345" });
    expect(parseHash("#/company/")).toEqual({ name: "company", code: "" });
  });
  it("一覧の絞り込み（既定は条件クリアのみ）", () => {
    expect(parseHash("#/list")).toEqual({
      name: "list",
      filters: { industry: "", prefecture: "", okOnly: true },
    });
    expect(parseHash("#/list?industry=%E9%8A%80%E8%A1%8C%E6%A5%AD&prefecture=%E6%9D%B1%E4%BA%AC%E9%83%BD&ok=0")).toEqual({
      name: "list",
      filters: { industry: "銀行業", prefecture: "東京都", okOnly: false },
    });
  });
});

describe("hash 生成", () => {
  it("listHash は既定値を省略し、往復できる", () => {
    expect(listHash({ industry: "", prefecture: "", okOnly: true })).toBe("#/list");
    const f = { industry: "情報・通信業", prefecture: "大阪府", okOnly: false };
    expect(parseHash(listHash(f))).toEqual({ name: "list", filters: f });
  });
  it("companyHash", () => {
    expect(companyHash("E00001")).toBe("#/company/E00001");
    expect(parseHash(companyHash("a/b"))).toEqual({ name: "company", code: "a/b" });
  });
});
