import { describe, expect, it } from "vitest";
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
const t = (name = "株式会社テスト商事", edinetCode = "E1") => ({ edinetCode, name });

describe("matchViolations", () => {
  it("正規化した社名の完全一致で紐づき、所在地（PDF記載のまま）を location に入れる", () => {
    const m = matchViolations([c({})], [t()]);
    expect(m.get("E1")).toEqual([
      { publishedDate: "2026-05-01", bureau: "東京労働局", law: "労働基準法第32条", summary: "違法な時間外労働をさせたもの", location: "東京都千代田区丸の内" },
    ]);
  });

  it("所在地・都道府県は条件にしない（本社と別県の事案も拾う）", () => {
    expect(matchViolations([c({ location: "大阪府大阪市北区" })], [t()]).get("E1")).toHaveLength(1);
  });

  it("社名が違えば紐づけない（区切りのない前方一致・部分一致は使わない）", () => {
    expect(matchViolations([c({ name: "テスト商事サービス（株）" })], [t()]).size).toBe(0);
    expect(matchViolations([c({ name: "新テスト商事（株）" })], [t()]).size).toBe(0);
  });

  it("「会社名＋空白＋事業場名」の事案名を拾う", () => {
    expect(matchViolations([c({ name: "テスト商事株式会社 東京支店" })], [t()]).get("E1")).toHaveLength(1);
    expect(matchViolations([c({ name: "株式会社テスト商事　大阪工場" })], [t()]).get("E1")).toHaveLength(1);
  });

  it("「会社名（法人格）＋事業場名」（空白なし）を拾う", () => {
    expect(matchViolations([c({ name: "テスト商事(株)大阪工場" })], [t()]).get("E1")).toHaveLength(1);
    expect(matchViolations([c({ name: "テスト商事（株）△△工場" })], [t()]).get("E1")).toHaveLength(1);
  });

  it("区切り記号（／・など）の後ろが事業場名でも拾う", () => {
    expect(matchViolations([c({ name: "テスト商事／福岡営業所" })], [t()]).get("E1")).toHaveLength(1);
  });

  it("会社名（正規化後）が3文字以下なら完全一致のみ", () => {
    const short = t("株式会社ABC");
    expect(matchViolations([c({ name: "ABC（株）" })], [short]).get("E1")).toHaveLength(1);
    expect(matchViolations([c({ name: "ABC 東京支店" })], [short]).size).toBe(0);
    expect(matchViolations([c({ name: "ABC(株)東京工場" })], [short]).size).toBe(0);
  });

  it("別会社の名前を含むだけの事案名は拾わない", () => {
    expect(matchViolations([c({ name: "テスト商事ホールディングス 東京支店" })], [t()]).size).toBe(0);
  });

  it("同じ会社の複数事案は公表日の新しい順に並べる", () => {
    const m = matchViolations([c({ publishedDate: "2025-01-01" }), c({ publishedDate: "2026-03-01" })], [t()]);
    expect(m.get("E1")!.map((v) => v.publishedDate)).toEqual(["2026-03-01", "2025-01-01"]);
  });

  it("同一事案の重複は1件、事業場が違えば別件", () => {
    expect(matchViolations([c({}), c({})], [t()]).get("E1")).toHaveLength(1);
    expect(matchViolations([c({}), c({ location: "大阪府大阪市" })], [t()]).get("E1")).toHaveLength(2);
  });
});
