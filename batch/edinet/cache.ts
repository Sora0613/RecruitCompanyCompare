// 有報CSVから抽出した値のキャッシュ（batch/.cache/edinet/<docID>.json）。
// docID は提出書類ごとに不変なので、再実行時に再利用して安全。抽出ロジックを変えたら FACTS_CACHE_VERSION を上げる。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EdinetFacts } from "./xbrlCsv";

export const FACTS_CACHE_VERSION = 6; // 6: 届出書の最新期と従業員の状況の読み方を修正 / 5: 育休取得率の拡張要素フォールバック・届出書対応（4: GC注記の判定を厳格化・給与と育休取得率の外れ値を null に / 3: 連結従業員数・男性育休取得率を追加）
const DOC_ID = /^[A-Za-z0-9]+$/;

function isNumOrNull(v: unknown): boolean {
  return v === null || (typeof v === "number" && Number.isFinite(v));
}

function isFacts(v: unknown): v is EdinetFacts {
  if (typeof v !== "object" || v === null) return false;
  const f = v as Record<string, unknown>;
  return (
    isNumOrNull(f.employees) &&
    isNumOrNull(f.consolidatedEmployees) &&
    isNumOrNull(f.maleParentalLeaveRate) &&
    isNumOrNull(f.averageAge) &&
    isNumOrNull(f.averageTenureYears) &&
    isNumOrNull(f.averageAnnualSalaryYen) &&
    Array.isArray(f.netIncomeHistory) &&
    f.netIncomeHistory.length === 5 &&
    f.netIncomeHistory.every(isNumOrNull) &&
    (f.goingConcernNote === null || typeof f.goingConcernNote === "boolean")
  );
}

export function readFactsCache(dir: string, docId: string): EdinetFacts | null {
  if (!DOC_ID.test(docId)) return null;
  try {
    const parsed = JSON.parse(readFileSync(join(dir, `${docId}.json`), "utf8")) as { version?: number; facts?: unknown };
    return parsed.version === FACTS_CACHE_VERSION && isFacts(parsed.facts) ? parsed.facts : null;
  } catch {
    return null;
  }
}

export function writeFactsCache(dir: string, docId: string, facts: EdinetFacts): void {
  if (!DOC_ID.test(docId)) throw new Error(`不正な docID: ${docId}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, `${docId}.json`), JSON.stringify({ version: FACTS_CACHE_VERSION, facts }));
}
