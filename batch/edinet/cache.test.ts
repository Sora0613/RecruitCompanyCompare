import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FACTS_CACHE_VERSION, readFactsCache, writeFactsCache } from "./cache";
import type { EdinetFacts } from "./xbrlCsv";

const facts: EdinetFacts = { employees: 1, consolidatedEmployees: 10, maleParentalLeaveRate: 88.8, averageAge: 36.75, averageTenureYears: 5, averageAnnualSalaryYen: 6, netIncomeHistory: [null, 1, 2, 3, 4], goingConcernNote: false };
let dir = "";
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }));

describe("facts キャッシュ", () => {
  it("抽出項目を増やしたのでバージョンは 3 以上", () => {
    expect(FACTS_CACHE_VERSION).toBeGreaterThanOrEqual(3);
  });
  it("書いたものを読める（ディレクトリは自動作成）", () => {
    dir = mkdtempSync(join(tmpdir(), "cache-"));
    const d = join(dir, "sub", "edinet");
    writeFactsCache(d, "S100ABCD", facts);
    expect(readFactsCache(d, "S100ABCD")).toEqual(facts);
  });
  it("無い・壊れている・バージョン違いは null", () => {
    dir = mkdtempSync(join(tmpdir(), "cache-"));
    expect(readFactsCache(dir, "S1")).toBeNull();
    writeFileSync(join(dir, "S2.json"), "{broken");
    expect(readFactsCache(dir, "S2")).toBeNull();
    writeFileSync(join(dir, "S3.json"), JSON.stringify({ version: -1, facts }));
    expect(readFactsCache(dir, "S3")).toBeNull();
    writeFileSync(join(dir, "S4.json"), JSON.stringify({ version: FACTS_CACHE_VERSION, facts: { employees: "x" } }));
    expect(readFactsCache(dir, "S4")).toBeNull();
    // 旧バージョン（抽出項目が増える前）のキャッシュは再利用しない
    writeFileSync(join(dir, "S5.json"), JSON.stringify({ version: 2, facts }));
    expect(readFactsCache(dir, "S5")).toBeNull();
  });
  it("docID に英数字以外（パス区切りなど）が含まれていれば拒否", () => {
    dir = mkdtempSync(join(tmpdir(), "cache-"));
    expect(() => writeFactsCache(dir, "../x", facts)).toThrow();
    expect(readFactsCache(dir, "../x")).toBeNull();
  });
});
