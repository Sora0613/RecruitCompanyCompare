import { describe, expect, it } from "vitest";
import type { Company } from "../../src/core/types";
import { matchViolations, type MhlwCase } from "./match";

const c = (o: Partial<MhlwCase>): MhlwCase => ({
  bureau: "東京労働局",
  name: "テスト商事（株）",
  location: "東京都千代田区丸の内",
  publishedDate: "2026-05-01",
  law: "労働基準法第32条",
  summary: "違法な時間外労働をさせたもの",
  ...o,
});

interface Target {
  edinetCode: string;
  name: string;
  prefecture: string | null;
  address: string;
}
const t = (o: Partial<Target>): Target => ({ edinetCode: "E1", name: "株式会社テスト商事", prefecture: "東京都", address: "千代田区丸の内1-1", ...o });

describe("matchViolations", () => {
  it("正規化した社名と都道府県が一致すれば紐づく", () => {
    const m = matchViolations([c({})], [t({})]);
    expect(m.get("E1")).toEqual<Company["violations"]>([
      { publishedDate: "2026-05-01", bureau: "東京労働局", law: "労働基準法第32条", summary: "違法な時間外労働をさせたもの" },
    ]);
  });

  it("社名が同じでも都道府県が違えば紐づけない", () => {
    expect(matchViolations([c({ location: "大阪府大阪市北区" })], [t({})]).size).toBe(0);
  });

  it("社名が違えば紐づけない（部分一致は使わない）", () => {
    expect(matchViolations([c({ name: "テスト商事サービス（株）" })], [t({})]).size).toBe(0);
  });

  it("会社側の都道府県が不明なら、所在地の市区町村以降の前方一致で代用する", () => {
    const ok = matchViolations([c({ location: "東京都千代田区" })], [t({ prefecture: null })]);
    expect(ok.get("E1")).toHaveLength(1);
    const ng = matchViolations([c({ location: "東京都港区" })], [t({ prefecture: null })]);
    expect(ng.size).toBe(0);
  });

  it("同じ会社の複数事案は公表日の新しい順に並べる", () => {
    const m = matchViolations([c({ publishedDate: "2025-01-01" }), c({ publishedDate: "2026-03-01" })], [t({})]);
    expect(m.get("E1")!.map((v) => v.publishedDate)).toEqual(["2026-03-01", "2025-01-01"]);
  });

  it("同一事案の重複は1件にする", () => {
    const m = matchViolations([c({}), c({})], [t({})]);
    expect(m.get("E1")).toHaveLength(1);
  });
});
