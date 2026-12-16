import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decodeCodeListCsv, parseCodeList, toSecCode4 } from "./codelist";

const sample = readFileSync(new URL("../__fixtures__/codelist-sample.csv", import.meta.url));

describe("toSecCode4", () => {
  it("5桁の末尾0を除く", () => {
    expect(toSecCode4("13760")).toBe("1376");
    expect(toSecCode4("130A0")).toBe("130A");
  });
  it("末尾が0でない5桁は null", () => {
    expect(toSecCode4("13761")).toBeNull();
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

import { zipSync } from "fflate";
import { fetchCodeList } from "./codelist";
import type { HttpClient } from "../http";

const HEAD =
  "ＥＤＩＮＥＴコード,提出者種別,上場区分,連結の有無,資本金,決算日,提出者名,提出者名（英字）,提出者名（ヨミ）,所在地,提出者業種,証券コード,提出者法人番号";
const META = "ダウンロード実行日,x,件数,1件";
const row = (o: { code?: string; kind?: string; listed?: string; kana?: string; sec?: string; corp?: string; addr?: string } = {}) =>
  `"${o.code ?? "E1"}","${o.kind ?? "内国法人・組合"}","${o.listed ?? "上場"}","有","1","3月31日","テスト株式会社","T","${o.kana ?? "テストカブシキガイシャ"}","${o.addr ?? "東京都千代田区"}","情報・通信業","${o.sec ?? "12340"}","${o.corp ?? "1234567890123"}"`;
const csv = (...rows: string[]) => [META, HEAD, ...rows].join("\r\n");

describe("parseCodeList（異常系・境界値・追加）", () => {
  it("データ行が0件なら空配列", () => {
    expect(parseCodeList(csv())).toEqual([]);
  });
  it("空文字は見出し行なしで例外", () => {
    expect(() => parseCodeList("")).toThrow(/見出し行/);
  });
  it("必須列が欠けていたら列名入りの例外", () => {
    const head = HEAD.replace("所在地,", "");
    expect(() => parseCodeList([META, head].join("\r\n"))).toThrow(/所在地/);
  });
  it("法人番号・読み・証券コードが空なら null", () => {
    const [e] = parseCodeList(csv(row({ corp: "", kana: "", sec: "" })));
    expect(e!.corporateNumber).toBeNull();
    expect(e!.nameKana).toBeNull();
    expect(e!.secCode).toBeNull();
  });
  it("読みの「ユウゲンガイシャ」・全角空白も除く", () => {
    const [e] = parseCodeList(csv(row({ kana: "ユウゲンガイシャ　テスト" })));
    expect(e!.nameKana).toBe("テスト");
  });
  it("非上場・外国法人は除く", () => {
    expect(parseCodeList(csv(row({ listed: "" }), row({ kind: "外国法人・組合" })))).toEqual([]);
  });
  it("列数が足りない行でも落ちない（欠けた値は空扱い）", () => {
    expect(parseCodeList([META, HEAD, '"E9"'].join("\r\n"))).toEqual([]);
  });
});

describe("fetchCodeList", () => {
  const http = (data: Uint8Array): HttpClient & { urls: string[] } => {
    const urls: string[] = [];
    return {
      urls,
      async get(url) {
        urls.push(url);
        return new Response(data);
      },
    };
  };
  it("ZIP に CSV がなければ例外", async () => {
    const zip = zipSync({ "readme.txt": new Uint8Array([1]) });
    await expect(fetchCodeList(http(zip))).rejects.toThrow(/CSVがありません/);
  });
  it("Shift_JIS の実フィクスチャを ZIP にして取り込める", async () => {
    const zip = zipSync({ "EdinetcodeDlInfo.csv": new Uint8Array(sample) });
    const r = await fetchCodeList(http(zip));
    expect(r.map((e) => e.edinetCode)).toEqual(["E00004", "E00007", "E02144"]);
  });
  it("拡張子 .CSV（大文字）も拾う", async () => {
    const zip = zipSync({ "A.CSV": new Uint8Array(sample) });
    expect((await fetchCodeList(http(zip))).length).toBe(3);
  });
});
