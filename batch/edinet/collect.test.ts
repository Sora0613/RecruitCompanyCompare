import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync } from "fflate";
import { afterEach, describe, expect, it } from "vitest";
import type { HttpClient } from "../http";
import { EdinetAuthError, type AnnualReportRef } from "./api";
import { collectFacts, collectReportRefs } from "./collect";

const json = (o: unknown) => new Response(JSON.stringify(o), { headers: { "content-type": "application/json" } });
const NO_WAIT = { sleep: async () => {}, backoffBaseMs: 0, maxRetries: 0 };
const okBody = (docId: string) => ({
  metadata: { status: "200" },
  results: [{ docID: docId, edinetCode: "E1", docTypeCode: "120", ordinanceCode: "010", periodEnd: "2026-03-31", submitDateTime: "2026-06-20 09:00", csvFlag: "1", withdrawalStatus: "0" }],
});

describe("collectReportRefs", () => {
  it("失敗した日はまとめて再試行し、成功すれば failedDates は空", async () => {
    const seen = new Map<string, number>();
    const http: HttpClient = {
      async get(url) {
        const d = /date=([\d-]+)/.exec(url)![1]!;
        const n = (seen.get(d) ?? 0) + 1;
        seen.set(d, n);
        if (d === "2026-06-02" && n === 1) return json({ metadata: { status: "500" } });
        return json(okBody("S" + d));
      },
    };
    const r = await collectReportRefs({ http, apiKey: "K", dates: ["2026-06-01", "2026-06-02"], targets: new Set(["E1"]), retry: NO_WAIT, concurrency: 2 });
    expect(r.failedDates).toEqual([]);
    expect(r.refs.map((x) => x.docId).sort()).toEqual(["S2026-06-01", "S2026-06-02"]);
    expect(seen.get("2026-06-02")).toBe(2);
  });
  it("再試行しても失敗する日は failedDates に残る（1日でも）", async () => {
    const http: HttpClient = { async get(url) { return url.includes("2026-06-02") ? json({ metadata: { status: "500" } }) : json(okBody("S1")); } };
    const r = await collectReportRefs({ http, apiKey: "K", dates: ["2026-06-01", "2026-06-02"], targets: new Set(["E1"]), retry: NO_WAIT, concurrency: 2 });
    expect(r.failedDates).toEqual(["2026-06-02"]);
  });
  it("対象外の会社は除く／認証エラーは即座に投げる", async () => {
    const http: HttpClient = { async get() { return json(okBody("S1")); } };
    expect((await collectReportRefs({ http, apiKey: "K", dates: ["2026-06-01"], targets: new Set(["EX"]), retry: NO_WAIT, concurrency: 1 })).refs).toEqual([]);
    const bad: HttpClient = { async get() { return json({ StatusCode: 401, message: "x" }); } };
    await expect(collectReportRefs({ http: bad, apiKey: "K", dates: ["2026-06-01"], targets: new Set(["E1"]), retry: NO_WAIT, concurrency: 1 })).rejects.toBeInstanceOf(EdinetAuthError);
  });
});

describe("collectFacts（キャッシュ再利用）", () => {
  let dir = "";
  afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));
  const HEADER = ["要素ID", "項目名", "コンテキストID", "相対年度", "連結・個別", "期間・時点", "ユニットID", "単位", "値"];
  const csv = [HEADER, ["jpcrp_cor:NumberOfEmployees", "", "CurrentYearInstant", "", "", "", "", "", "321"]]
    .map((r) => r.map((c) => `"${c}"`).join("\t")).join("\r\n") + "\r\n";
  const zip = zipSync({ "x/jpcrp030000-asr-1.csv": new Uint8Array(Buffer.from(csv, "utf16le")) });
  const refs = new Map<string, AnnualReportRef>([["E1", { docId: "S100", edinetCode: "E1", periodEnd: "2026-03-31", submittedAt: "x", docType: "annualReport" }]]);

  it("2回目はキャッシュから読み、ネットワークに行かない。失敗は failures に数える", async () => {
    dir = mkdtempSync(join(tmpdir(), "collect-"));
    let calls = 0;
    const http: HttpClient = { async get() { calls++; return new Response(zip); } };
    const first = await collectFacts({ http, apiKey: "K", refs, cacheDir: dir, retry: NO_WAIT, concurrency: 2 });
    expect(first.facts.get("E1")!.facts.employees).toBe(321);
    expect(first.cacheHits).toBe(0);
    expect(calls).toBe(1);
    const second = await collectFacts({ http, apiKey: "K", refs, cacheDir: dir, retry: NO_WAIT, concurrency: 2 });
    expect(second.facts.get("E1")!.facts.employees).toBe(321);
    expect(second.cacheHits).toBe(1);
    expect(calls).toBe(1);

    const failing: HttpClient = { async get() { throw new Error("boom"); } };
    const third = await collectFacts({ http: failing, apiKey: "K", refs: new Map([["E2", { docId: "S200", edinetCode: "E2", periodEnd: null, submittedAt: "x", docType: "annualReport" }]]), cacheDir: dir, retry: NO_WAIT, concurrency: 1 });
    expect(third.failures).toBe(1);
    expect(third.facts.size).toBe(0);
  });

  it("有価証券届出書は Prior1Year で読み、docType と提出日を返す。主要項目が空なら採用しない", async () => {
    dir = mkdtempSync(join(tmpdir(), "collect-"));
    const mk = (rows: string[][]) => {
      const text = [HEADER, ...rows].map((r) => r.map((c) => `"${c}"`).join("\t")).join("\r\n") + "\r\n";
      return zipSync({ "x/jpcrp020000-srs-1.csv": new Uint8Array(Buffer.from(text, "utf16le")) });
    };
    const withValue = mk([["jpcrp_cor:NumberOfEmployees", "", "Prior1YearInstant", "", "", "", "", "", "55"]]);
    const empty = mk([["jpcrp_cor:Other", "", "Prior1YearInstant", "", "", "", "", "", "1"]]);
    const mkRefs = (id: string) => new Map<string, AnnualReportRef>([["E9", { docId: id, edinetCode: "E9", periodEnd: null, submittedAt: "2026-09-01 10:00", docType: "registrationStatement" }]]);
    const ok = await collectFacts({ http: { async get() { return new Response(withValue); } }, apiKey: "K", refs: mkRefs("R1"), cacheDir: dir, retry: NO_WAIT, concurrency: 1 });
    const got = ok.facts.get("E9")!;
    expect(got.facts.employees).toBe(55);
    expect(got.docType).toBe("registrationStatement");
    expect(got.periodEnd).toBe("2026-09-01");
    const none = await collectFacts({ http: { async get() { return new Response(empty); } }, apiKey: "K", refs: mkRefs("R2"), cacheDir: dir, retry: NO_WAIT, concurrency: 1 });
    expect(none.facts.size).toBe(0);
    expect(none.failures).toBe(0);
  });
});
