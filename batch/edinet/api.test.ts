import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import type { HttpClient } from "../http";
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
      { docID: "S1", edinetCode: "E1", secCode: "13760", docTypeCode: "120", periodEnd: "2026-03-31", submitDateTime: "2026-06-20 09:00", csvFlag: "1", withdrawalStatus: "0" },
      { docID: "S2", edinetCode: "E2", secCode: "10000", docTypeCode: "030", periodEnd: null, submitDateTime: "2026-06-20 09:00", csvFlag: "1", withdrawalStatus: "0" },
      { docID: "S3", edinetCode: "E3", secCode: "20000", docTypeCode: "120", periodEnd: "2026-03-31", submitDateTime: "2026-06-20 09:00", csvFlag: "0", withdrawalStatus: "0" },
      { docID: "S4", edinetCode: "E4", secCode: "30000", docTypeCode: "120", periodEnd: "2026-03-31", submitDateTime: "2026-06-20 09:00", csvFlag: "1", withdrawalStatus: "2" },
    ],
  };

  it("書類一覧API(v2, type=2)を叩き、有報(120)・CSVあり・取下げでないものだけ返す", async () => {
    const http = fakeHttp(() => json(body));
    const r = await listAnnualReports(http, "KEY", "2026-06-20");
    expect(r).toEqual([{ docId: "S1", edinetCode: "E1", periodEnd: "2026-03-31", submittedAt: "2026-06-20 09:00" }]);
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
      { docId: "A", edinetCode: "E1", periodEnd: "2025-03-31", submittedAt: "2025-06-20 09:00" },
      { docId: "B", edinetCode: "E1", periodEnd: "2026-03-31", submittedAt: "2026-06-19 09:00" },
      { docId: "C", edinetCode: "E2", periodEnd: "2026-03-31", submittedAt: "2026-06-20 09:00" },
    ];
    const m = pickLatestPerCompany(refs);
    expect(m.get("E1")!.docId).toBe("B");
    expect(m.get("E2")!.docId).toBe("C");
    expect(m.size).toBe(2);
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
