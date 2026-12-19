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
const t = (name = "株式会社テスト商事", edinetCode = "E1", prefecture: string | null = "東京都") => ({ edinetCode, name, prefecture });

describe("matchViolations", () => {
  it("正規化した社名の完全一致で紐づき、所在地（PDF記載のまま）を location に入れる", () => {
    const m = matchViolations([c({})], [t()]);
    expect(m.get("E1")).toEqual([
      { publishedDate: "2026-05-01", bureau: "東京労働局", law: "労働基準法第32条", summary: "違法な時間外労働をさせたもの", location: "東京都千代田区丸の内" },
    ]);
  });

  it("完全一致でも事案の都道府県が本社と違えば紐づけない", () => {
    expect(matchViolations([c({ location: "大阪府大阪市北区" })], [t()]).size).toBe(0);
  });

  it("本社都道府県が null なら完全一致では紐づけない", () => {
    expect(matchViolations([c({})], [t("株式会社テスト商事", "E1", null)]).size).toBe(0);
  });

  it("本社都道府県が null でも事業場名付きなら紐づく", () => {
    expect(matchViolations([c({ name: "テスト商事（株） 大阪工場", location: "大阪府大阪市" })], [t("株式会社テスト商事", "E1", null)]).get("E1")).toHaveLength(1);
  });

  it("大文字小文字・社名内の空白は区別する", () => {
    expect(matchViolations([c({ name: "（株）ＮＥＸＴ ＯＮＥ", location: "東京都港区" })], [t("株式会社NextOne")]).size).toBe(0);
    expect(matchViolations([c({ name: "（株）ＡＢ ＣＤＥ", location: "東京都港区" })], [t("株式会社ＡＢＣＤＥ")]).size).toBe(0);
  });

  describe("実例", () => {
    it("NEXT ONE（島根）× NexTone（東京）は一致しない", () => {
      expect(matchViolations([c({ name: "（株）ＮＥＸＴ ＯＮＥ", location: "島根県出雲市" })], [t("株式会社ＮｅｘＴｏｎｅ")]).size).toBe(0);
    });
    it("日本コークス工業（東京都江東区）は一致", () => {
      expect(matchViolations([c({ name: "日本コークス工業（株）", location: "東京都江東区", bureau: "福岡労働局" })], [t("日本コークス工業株式会社", "E2")]).get("E2")).toHaveLength(1);
    });
    it("クニミネ工業（株） 小名浜工場（福島）は事業場名で一致", () => {
      expect(matchViolations([c({ name: "クニミネ工業（株） 小名浜工場", location: "福島県いわき市" })], [t("クニミネ工業株式会社", "E3")]).get("E3")).toHaveLength(1);
    });
    it("サンテック（新潟）× サンテック（東京）は一致しない", () => {
      expect(matchViolations([c({ name: "（株）サンテック", location: "新潟県上越市" })], [t("株式会社サンテック")]).size).toBe(0);
    });
    it("大林組（山梨）× 大林組（東京）は一致しない", () => {
      expect(matchViolations([c({ name: "（株）大林組", location: "山梨県甲府市" })], [t("株式会社大林組")]).size).toBe(0);
    });
    it("南総通運（千葉）× 南総通運（千葉）は一致", () => {
      expect(matchViolations([c({ name: "南総通運（株）", location: "千葉県東金市" })], [t("南総通運株式会社", "E4", "千葉県")]).get("E4")).toHaveLength(1);
    });
  });

  it("事業場名が拠点を表す語で終わらなければ事業場名付きとして扱わない", () => {
    expect(matchViolations([c({ name: "テスト商事 山田太郎", location: "大阪府大阪市" })], [t()]).size).toBe(0);
  });

  it("社名が違えば紐づけない（区切りのない前方一致・部分一致は使わない）", () => {
    expect(matchViolations([c({ name: "テスト商事サービス（株）" })], [t()]).size).toBe(0);
    expect(matchViolations([c({ name: "新テスト商事（株）" })], [t()]).size).toBe(0);
  });

  it("「会社名＋空白＋事業場名」の事案名を拾う", () => {
    expect(matchViolations([c({ name: "テスト商事株式会社 東京支店" })], [t()]).get("E1")).toHaveLength(1);
    expect(matchViolations([c({ name: "株式会社テスト商事　大阪工場", location: "大阪府大阪市" })], [t()]).get("E1")).toHaveLength(1);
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
    expect(matchViolations([c({ name: "ABC（株） 東京支店" })], [short]).size).toBe(0);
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
    expect(matchViolations([c({}), c({ location: "東京都新宿区" })], [t()]).get("E1")).toHaveLength(2);
  });
});
