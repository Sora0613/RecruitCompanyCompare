import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeCodeListCsv, parseCodeList, toSecCode4 } from "./codelist";

const sample = readFileSync(new URL("../__fixtures__/codelist-sample.csv", import.meta.url));

describe("toSecCode4", () => {
  it("5桁の末尾0を除く", () => {
    expect(toSecCode4("13760")).toBe("1376");
    expect(toSecCode4("130A0")).toBe("130A");
  });
  it("空・不正は null", () => {
    expect(toSecCode4("")).toBeNull();
    expect(toSecCode4("123")).toBeNull();
  });
});

describe("parseCodeList（EDINETコードリスト, Shift_JIS）", () => {
  const entries = parseCodeList(decodeCodeListCsv(new Uint8Array(sample)));

  it("上場かつ内国法人のみ残す（非上場・外国法人は除く）", () => {
    expect(entries.map((e) => e.edinetCode)).toEqual(["E00004", "E00007", "E02144"]);
  });

  it("項目を取り出す", () => {
    const toyota = entries.find((e) => e.edinetCode === "E02144")!;
    expect(toyota).toMatchObject({
      secCode: "7203",
      corporateNumber: "1180301018771",
      name: "トヨタ自動車株式会社",
      industry: "輸送用機器",
      address: "豊田市トヨタ町１番地",
    });
    // 住所に都道府県が含まれない場合は null（後段で gBizINFO から補う）
    expect(toyota.prefecture).toBeNull();
  });

  it("読みは「カブシキガイシャ」と空白を除く", () => {
    const e = entries.find((e) => e.edinetCode === "E00004")!;
    expect(e.nameKana).toBe("カネコシュビョウ");
  });

  it("住所に都道府県があれば取り出す", () => {
    const csv = [
      "ダウンロード実行日,x,件数,1件",
      "ＥＤＩＮＥＴコード,提出者種別,上場区分,連結の有無,資本金,決算日,提出者名,提出者名（英字）,提出者名（ヨミ）,所在地,提出者業種,証券コード,提出者法人番号",
      '"E1","内国法人・組合","上場","有","1","3月31日","テスト株式会社","T","テストカブシキガイシャ","東京都千代田区丸の内1-1","情報・通信業","12340","1234567890123"',
    ].join("\r\n");
    expect(parseCodeList(csv)[0]!.prefecture).toBe("東京都");
  });

  it("必須の見出しがなければ例外", () => {
    expect(() => parseCodeList("a,b\r\nc,d\r\n1,2")).toThrow();
  });
});
