import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { HttpClient } from "../http";
const RETRY = { sleep: async () => {}, backoffBaseMs: 0 };
import { EdinetAuthError, fetchCsvText, listAnnualReports, pickLatestPerCompany, weekdaysBack, type AnnualReportRef } from "./api";

function fakeHttp(handler: (url: string) => Response): HttpClient & { urls: string[] } {
  const urls: string[] = [];
  return {
    urls,
    async get(url) {
      urls.push(url);
      return handler(url);
    },
  };
}
const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json; charset=utf-8" } });

describe("weekdaysBack", () => {
  it("基準日から遡って土日を除いた日付を新しい順に返す", () => {
    const d = weekdaysBack(new Date("2026-12-16T00:00:00Z"), 7);
    // 2026-12-16 は水曜。12/12,13 は土日
    expect(d).toEqual(["2026-12-16", "2026-12-15", "2026-12-14", "2026-12-11", "2026-12-10"]);
  });
});

describe("listAnnualReports", () => {
  const body = {
    metadata: { status: "200", message: "OK" },
    results: [
      { docID: "S1", edinetCode: "E1", secCode: "13760", docTypeCode: "120", ordinanceCode: "010", periodEnd: "2026-03-31", submitDateTime: "2026-06-20 09:00", csvFlag: "1", withdrawalStatus: "0" },
      { docID: "S2", edinetCode: "E2", secCode: "10000", docTypeCode: "030", ordinanceCode: "010", periodEnd: null, submitDateTime: "2026-06-20 09:00", csvFlag: "1", withdrawalStatus: "0" },
      { docID: "S3", edinetCode: "E3", secCode: "20000", docTypeCode: "120", ordinanceCode: "010", periodEnd: "2026-03-31", submitDateTime: "2026-06-20 09:00", csvFlag: "0", withdrawalStatus: "0" },
      { docID: "S4", edinetCode: "E4", secCode: "30000", docTypeCode: "120", ordinanceCode: "010", periodEnd: "2026-03-31", submitDateTime: "2026-06-20 09:00", csvFlag: "1", withdrawalStatus: "2" },
    ],
  };

  it("書類一覧API(v2, type=2)を叩き、有報(120)と有価証券届出書(030)・CSVあり・取下げでないものだけ返す", async () => {
    const http = fakeHttp(() => json(body));
    const r = await listAnnualReports(http, "KEY", "2026-06-20");
    expect(r).toEqual([
      { docId: "S1", edinetCode: "E1", periodEnd: "2026-03-31", submittedAt: "2026-06-20 09:00", docType: "annualReport" },
      { docId: "S2", edinetCode: "E2", periodEnd: null, submittedAt: "2026-06-20 09:00", docType: "registrationStatement" },
    ]);
    expect(http.urls[0]).toBe("https://api.edinet-fsa.go.jp/api/v2/documents.json?date=2026-06-20&type=2&Subscription-Key=KEY");
  });

  it("results が空でもエラーにしない", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "200" }, results: [] }));
    expect(await listAnnualReports(http, "KEY", "2026-06-21")).toEqual([]);
  });

  it("401 はキー不正として専用エラー（リトライ不要）", async () => {
    const http = fakeHttp(() => json({ StatusCode: 401, message: "Access denied due to invalid subscription key." }));
    await expect(listAnnualReports(http, "BAD", "2026-06-20")).rejects.toBeInstanceOf(EdinetAuthError);
  });

  it("metadata.status が 200 以外ならエラー", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "404", message: "Not Found" } }));
    await expect(listAnnualReports(http, "KEY", "2026-06-20")).rejects.toThrow(/404/);
  });
});

describe("pickLatestPerCompany", () => {
  it("会社ごとに提出日時が最新の1件だけ残す", () => {
    const refs: AnnualReportRef[] = [
      { docId: "A", edinetCode: "E1", periodEnd: "2025-03-31", submittedAt: "2025-06-20 09:00", docType: "annualReport" },
      { docId: "B", edinetCode: "E1", periodEnd: "2026-03-31", submittedAt: "2026-06-19 09:00", docType: "annualReport" },
      { docId: "C", edinetCode: "E2", periodEnd: "2026-03-31", submittedAt: "2026-06-20 09:00", docType: "annualReport" },
    ];
    const m = pickLatestPerCompany(refs);
    expect(m.get("E1")!.docId).toBe("B");
    expect(m.get("E2")!.docId).toBe("C");
    expect(m.size).toBe(2);
  });
});

describe("pickLatestPerCompany（有価証券届出書）", () => {
  const ref = (docId: string, docType: AnnualReportRef["docType"], submittedAt: string): AnnualReportRef => ({ docId, edinetCode: "E1", periodEnd: null, submittedAt, docType });
  it("有報が1件でもあれば、より新しい届出書があっても有報を使う", () => {
    const m = pickLatestPerCompany([ref("R", "registrationStatement", "2026-09-01 09:00"), ref("A", "annualReport", "2026-06-01 09:00")]);
    expect(m.get("E1")!.docId).toBe("A");
  });
  it("有報がなければ最新の届出書を使う", () => {
    const m = pickLatestPerCompany([ref("R1", "registrationStatement", "2026-05-01 09:00"), ref("R2", "registrationStatement", "2026-09-01 09:00")]);
    expect(m.get("E1")!.docId).toBe("R2");
  });
});

describe("fetchCsvText", () => {
  it("type=5 の ZIP から有報の CSV(UTF-16LE) を取り出す", async () => {
    const csv = Buffer.from('"要素ID"\t"値"\r\n', "utf16le");
    const zip = zipSync({
      "XBRL_TO_CSV/jpcrp030000-asr-001_E00001-000_2026-03-31_01_2026-06-20.csv": new Uint8Array(csv),
      "XBRL_TO_CSV/jpaud-aar-cn-001_E00001-000_2026-03-31_01_2026-06-20.csv": new Uint8Array(Buffer.from("x", "utf16le")),
    });
    const http = fakeHttp(() => new Response(zip, { headers: { "content-type": "application/octet-stream" } }));
    const text = await fetchCsvText(http, "KEY", "S1");
    expect(text).toBe('"要素ID"\t"値"\r\n');
    expect(http.urls[0]).toBe("https://api.edinet-fsa.go.jp/api/v2/documents/S1?type=5&Subscription-Key=KEY");
  });

  it("Content-Type が JSON ならエラー情報として例外", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "404", message: "Not Found" } }));
    await expect(fetchCsvText(http, "KEY", "S1")).rejects.toThrow(/404/);
  });

  it("ZIP に有報CSVがなければ例外", async () => {
    const zip = zipSync({ "readme.txt": new Uint8Array([1]) });
    const http = fakeHttp(() => new Response(zip, { headers: { "content-type": "application/octet-stream" } }));
    await expect(fetchCsvText(http, "KEY", "S1")).rejects.toThrow();
  });
});

import { HttpError } from "../http";

describe("listAnnualReports（異常系・境界値・追加）", () => {
  it("HTTP 401（例外）もキー不正として EdinetAuthError に変換する", async () => {
    const http: HttpClient = {
      async get(url) {
        throw new HttpError(401, url);
      },
    };
    await expect(listAnnualReports(http, "BAD", "2026-06-20")).rejects.toBeInstanceOf(EdinetAuthError);
  });
  it("401 以外の HttpError はそのまま伝える", async () => {
    const http: HttpClient = {
      async get(url) {
        throw new HttpError(500, url);
      },
    };
    await expect(listAnnualReports(http, "KEY", "2026-06-20")).rejects.toMatchObject({ status: 500 });
  });
  it("HTTP 200 の {StatusCode:429} は再試行し、使い切ったらコードとメッセージを含む例外", async () => {
    const http = fakeHttp(() => json({ StatusCode: 429, message: "Rate limit" }));
    await expect(listAnnualReports(http, "KEY", "2026-06-20", RETRY)).rejects.toThrow(/429.*Rate limit/);
    expect(http.urls).toHaveLength(4);
  });
  it("StatusCode はあるが message がなくても落ちずに例外（5xx は再試行）", async () => {
    const http = fakeHttp(() => json({ StatusCode: 500 }));
    await expect(listAnnualReports(http, "KEY", "2026-06-20", RETRY)).rejects.toThrow(/500/);
    expect(http.urls).toHaveLength(4);
  });
  it("本文の {StatusCode:429} のあと成功すれば結果を返す（指数バックオフで待つ）", async () => {
    const seq = [json({ StatusCode: 429, message: "x" }), json({ metadata: { status: "503" } }), json({ metadata: { status: "200" }, results: [] })];
    const http = fakeHttp(() => seq.shift()!);
    const waits: number[] = [];
    expect(await listAnnualReports(http, "KEY", "2026-06-20", { sleep: async (ms) => void waits.push(ms), backoffBaseMs: 100 })).toEqual([]);
    expect(waits).toEqual([100, 200]);
  });
  it("metadata.status 429/5xx も一時エラーとして再試行する", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "429", message: "Too Many" } }));
    await expect(listAnnualReports(http, "KEY", "2026-06-20", RETRY)).rejects.toThrow(/429/);
    expect(http.urls).toHaveLength(4);
  });
  it("401 は再試行しない", async () => {
    const http = fakeHttp(() => json({ StatusCode: 401, message: "denied" }));
    await expect(listAnnualReports(http, "BAD", "2026-06-20", RETRY)).rejects.toBeInstanceOf(EdinetAuthError);
    expect(http.urls).toHaveLength(1);
  });
  it("404 など恒久エラーも再試行しない", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "404", message: "Not Found" } }));
    await expect(listAnnualReports(http, "KEY", "2026-06-20", RETRY)).rejects.toThrow(/404/);
    expect(http.urls).toHaveLength(1);
  });
  it("metadata がない本文は status undefined でエラー", async () => {
    const http = fakeHttp(() => json({}));
    await expect(listAnnualReports(http, "KEY", "2026-06-20")).rejects.toThrow(/undefined/);
  });
  it("metadata.status のエラーメッセージを含める", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "400", message: "Bad Request" } }));
    await expect(listAnnualReports(http, "KEY", "2026-06-20")).rejects.toThrow(/400 Bad Request/);
  });
  it("results がなくても（status 200）空配列", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "200" } }));
    expect(await listAnnualReports(http, "KEY", "2026-06-20")).toEqual([]);
  });
  it("必須項目（docID / edinetCode / submitDateTime）が欠けた行は除外し、periodEnd 欠落は null", async () => {
    const base = { docTypeCode: "120", ordinanceCode: "010", csvFlag: "1", withdrawalStatus: "0" };
    const http = fakeHttp(() =>
      json({
        metadata: { status: "200" },
        results: [
          { ...base, edinetCode: "E1", submitDateTime: "2026-06-20 09:00" },
          { ...base, docID: "S2", submitDateTime: "2026-06-20 09:00" },
          { ...base, docID: "S3", edinetCode: "E3" },
          { ...base, docID: "S4", edinetCode: null, submitDateTime: "x" },
          { ...base, docID: "S5", edinetCode: "E5", submitDateTime: "2026-06-20 09:00" },
        ],
      }),
    );
    expect(await listAnnualReports(http, "KEY", "2026-06-20")).toEqual([
      { docId: "S5", edinetCode: "E5", periodEnd: null, submittedAt: "2026-06-20 09:00", docType: "annualReport" },
    ]);
  });
  it("API キーは URL エンコードされる", async () => {
    const http = fakeHttp(() => json({ metadata: { status: "200" }, results: [] }));
    await listAnnualReports(http, "a b&c", "2026-06-20");
    expect(http.urls[0]).toContain("Subscription-Key=a%20b%26c");
  });
});

describe("weekdaysBack（JST 基準）", () => {
  it("UTC ではまだ前日でも JST の日付を基準にする", () => {
    // 2026-12-15T16:00Z = JST 2026-12-16 01:00（水曜）
    expect(weekdaysBack(new Date("2026-12-15T16:00:00Z"), 2)).toEqual(["2026-12-16", "2026-12-15"]);
  });
});

describe("weekdaysBack（境界値・追加）", () => {
  it("days=0 なら空", () => {
    expect(weekdaysBack(new Date("2026-12-16T00:00:00Z"), 0)).toEqual([]);
  });
  it("基準日が土曜なら土日を飛ばして金曜から", () => {
    expect(weekdaysBack(new Date("2026-12-12T10:00:00Z"), 2)).toEqual(["2026-12-11"]);
  });
  it("月をまたぐ", () => {
    expect(weekdaysBack(new Date("2026-12-01T00:00:00Z"), 2)).toEqual(["2026-12-01", "2026-11-30"]);
  });
});

describe("pickLatestPerCompany（追加）", () => {
  it("空配列なら空 Map", () => {
    expect(pickLatestPerCompany([]).size).toBe(0);
  });
  it("提出日時が同じなら先のものを残す", () => {
    const m = pickLatestPerCompany([
      { docId: "A", edinetCode: "E1", periodEnd: null, submittedAt: "2026-06-20 09:00", docType: "annualReport" },
      { docId: "B", edinetCode: "E1", periodEnd: null, submittedAt: "2026-06-20 09:00", docType: "annualReport" },
    ]);
    expect(m.get("E1")!.docId).toBe("A");
  });
});

describe("fetchCsvText（異常系・追加）", () => {
  it("JSON 応答の StatusCode 401 は EdinetAuthError", async () => {
    const http = fakeHttp(() => json({ StatusCode: 401, message: "denied" }));
    await expect(fetchCsvText(http, "BAD", "S1")).rejects.toBeInstanceOf(EdinetAuthError);
  });
  it("JSON 応答の StatusCode 429（metadata なし）は再試行し、使い切ったらコードとメッセージを含む例外", async () => {
    const http = fakeHttp(() => json({ StatusCode: 429, message: "slow down" }));
    await expect(fetchCsvText(http, "KEY", "S1", RETRY)).rejects.toThrow(/S1.*429.*slow down/);
    expect(http.urls).toHaveLength(4);
  });
  it("JSON 応答の 429 のあと ZIP が返れば成功する", async () => {
    const zip = zipSync({ "x/jpcrp030000-asr-1.csv": new Uint8Array(Buffer.from("ok", "utf16le")) });
    const seq: Response[] = [json({ StatusCode: 429, message: "x" }), new Response(zip)];
    const http = fakeHttp(() => seq.shift()!);
    expect(await fetchCsvText(http, "KEY", "S1", RETRY)).toBe("ok");
  });
  it("上限を超える CSV は例外", async () => {
    const zip = zipSync({ "a/jpcrp030000-asr-1.csv": new Uint8Array(Buffer.from("0123456789", "utf16le")) });
    const http = fakeHttp(() => new Response(zip));
    await expect(fetchCsvText(http, "KEY", "S1", { ...RETRY, maxUnzipBytes: 4 })).rejects.toThrow(/上限/);
  });
  it("JSON 応答で何も情報がなくても例外（docId を含む）", async () => {
    const http = fakeHttp(() => json({}));
    await expect(fetchCsvText(http, "KEY", "S1")).rejects.toThrow(/S1/);
  });
  it("Content-Type ヘッダがなくても ZIP として読む", async () => {
    const csv = Buffer.from("a", "utf16le");
    const zip = zipSync({ "x/jpcrp030000-asr-1.csv": new Uint8Array(csv) });
    const http = fakeHttp(() => new Response(zip));
    expect(await fetchCsvText(http, "KEY", "S1")).toBe("a");
  });
  it("jpcrp030000-asr がなければ jpaud 以外で最大の CSV を使う", async () => {
    const zip = zipSync({
      "a/small.csv": new Uint8Array(Buffer.from("s", "utf16le")),
      "a/big.csv": new Uint8Array(Buffer.from("bigger", "utf16le")),
      "a/jpaud-x.csv": new Uint8Array(Buffer.from("the biggest audit file here", "utf16le")),
    });
    const http = fakeHttp(() => new Response(zip));
    expect(await fetchCsvText(http, "KEY", "S1")).toBe("bigger");
  });
  it("ZIP に jpaud の CSV しかなければ例外", async () => {
    const zip = zipSync({ "a/jpaud-x.csv": new Uint8Array([1, 0]) });
    const http = fakeHttp(() => new Response(zip));
    await expect(fetchCsvText(http, "KEY", "S1")).rejects.toThrow(/CSV がありません/);
  });
  it("拡張子は大文字小文字を問わない（.CSV）", async () => {
    const zip = zipSync({ "a/jpcrp030000-asr-1.CSV": new Uint8Array(Buffer.from("z", "utf16le")) });
    const http = fakeHttp(() => new Response(zip));
    expect(await fetchCsvText(http, "KEY", "S1")).toBe("z");
  });
  it("届出書の CSV（jpcrp020000-srs）を選ぶ", async () => {
    const zip = zipSync({
      "a/jpaud-x.csv": new Uint8Array(Buffer.from("the biggest audit file here, longer", "utf16le")),
      "a/jpcrp020000-srs-001.csv": new Uint8Array(Buffer.from("srs", "utf16le")),
      "a/other-bigger.csv": new Uint8Array(Buffer.from("other bigger file", "utf16le")),
    });
    const http = fakeHttp(() => new Response(zip));
    expect(await fetchCsvText(http, "KEY", "S1")).toBe("srs");
  });
  it("HTTP 401 例外は EdinetAuthError に変換する", async () => {
    const http: HttpClient = {
      async get(url) {
        throw new HttpError(401, url);
      },
    };
    await expect(fetchCsvText(http, "BAD", "S1")).rejects.toBeInstanceOf(EdinetAuthError);
  });
});

describe("EdinetAuthError", () => {
  it("name と既定メッセージを持つ", () => {
    const e = new EdinetAuthError();
    expect(e.name).toBe("EdinetAuthError");
    expect(e.message).toMatch(/EDINET_API_KEY/);
    expect(new EdinetAuthError("x").message).toBe("x");
  });
});

describe("listAnnualReports の府令コード", () => {
  it("投資信託などの報告書（府令コード 030）は拾わない", async () => {
    const base = { csvFlag: "1", withdrawalStatus: "0", docTypeCode: "120", periodEnd: "2026-05-31", submitDateTime: "2026-08-28 09:00", edinetCode: "E1" };
    const http = { get: async () => new Response(JSON.stringify({ metadata: { status: "200" }, results: [
      { ...base, docID: "FUND", ordinanceCode: "030" },
      { ...base, docID: "CORP", ordinanceCode: "010" },
    ] })) };
    const out = await listAnnualReports(http as never, "k", "2026-08-28");
    expect(out.map((r) => r.docId)).toEqual(["CORP"]);
  });
});
