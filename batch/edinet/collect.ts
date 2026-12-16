// EDINET の収集フェーズ（書類一覧 → 有報／有価証券届出書のCSV）。同時実行数は pool で制限し、ホストごとの間隔は HttpClient が守る。
import type { HttpClient } from "../http";
import { errorMessage } from "../errors";
import { mapPool } from "../pool";
import { EdinetAuthError, fetchCsvText, listAnnualReports, type AnnualReportRef, type EdinetDocType, type RetryOptions } from "./api";
import { readFactsCache, writeFactsCache } from "./cache";
import { extractFacts, type EdinetFacts } from "./xbrlCsv";

type Log = (msg: string) => void;
const noLog: Log = () => {};

export interface CollectRefsInput {
  http: HttpClient;
  apiKey: string;
  dates: string[];
  targets: Set<string>;
  retry?: RetryOptions;
  concurrency: number;
  log?: Log;
}

/** 書類一覧を日付ごとに取得。失敗した日はまとめて1回再試行し、残った日を failedDates で返す */
export async function collectReportRefs(input: CollectRefsInput): Promise<{ refs: AnnualReportRef[]; failedDates: string[] }> {
  const log = input.log ?? noLog;
  const refs: AnnualReportRef[] = [];
  const pass = async (dates: string[]): Promise<string[]> => {
    const failed: string[] = [];
    let done = 0;
    await mapPool(dates, input.concurrency, async (date) => {
      try {
        for (const r of await listAnnualReports(input.http, input.apiKey, date, input.retry)) if (input.targets.has(r.edinetCode)) refs.push(r);
      } catch (e) {
        if (e instanceof EdinetAuthError) throw e;
        failed.push(date);
        log(`書類一覧 ${date} の取得に失敗: ${errorMessage(e)}`);
      }
      if (++done % 50 === 0) log(`  書類一覧 ${done}/${dates.length}`);
    });
    return failed.sort();
  };
  let failedDates = await pass(input.dates);
  if (failedDates.length > 0) {
    log(`書類一覧の失敗 ${failedDates.length} 日をまとめて再試行`);
    failedDates = await pass(failedDates);
  }
  return { refs, failedDates };
}

export interface CollectFactsInput {
  http: HttpClient;
  apiKey: string;
  /** 会社ごとの最新の有報 */
  refs: Map<string, AnnualReportRef>;
  cacheDir: string;
  retry?: RetryOptions;
  concurrency: number;
  log?: Log;
}

export interface CollectedFacts {
  facts: Map<string, { docId: string; periodEnd: string | null; docType: EdinetDocType; facts: EdinetFacts }>;
  cacheHits: number;
  failures: number;
}

function hasMainValue(f: EdinetFacts): boolean {
  return [f.employees, f.averageAge, f.averageTenureYears, f.averageAnnualSalaryYen].some((v) => v !== null) || f.netIncomeHistory.some((v) => v !== null);
}

/** 有報（なければ届出書）のCSVから値を抽出。docID ごとのキャッシュがあればネットワークを使わない */
export async function collectFacts(input: CollectFactsInput): Promise<CollectedFacts> {
  const log = input.log ?? noLog;
  const out: CollectedFacts = { facts: new Map(), cacheHits: 0, failures: 0 };
  const entries = [...input.refs];
  let done = 0;
  await mapPool(entries, input.concurrency, async ([code, ref]) => {
    try {
      let facts = readFactsCache(input.cacheDir, ref.docId);
      if (facts) out.cacheHits++;
      else {
        facts = extractFacts(await fetchCsvText(input.http, input.apiKey, ref.docId, input.retry), ref.docType);
        writeFactsCache(input.cacheDir, ref.docId, facts);
      }
      // 届出書は主要項目が1つも取れなければ採用しない（組込方式などで値が無い場合）
      if (ref.docType === "registrationStatement" && !hasMainValue(facts)) return;
      // 届出書の一覧には対象期間がないため、提出日（YYYY-MM-DD）を入れる。docType で区別できる
      const periodEnd = ref.periodEnd ?? (ref.docType === "registrationStatement" ? ref.submittedAt.slice(0, 10) : null);
      out.facts.set(code, { docId: ref.docId, periodEnd, docType: ref.docType, facts });
    } catch (e) {
      if (e instanceof EdinetAuthError) throw e;
      out.failures++;
      log(`有報CSV ${code} (${ref.docId}) の取得/解析に失敗: ${errorMessage(e)}`);
    }
    if (++done % 100 === 0) log(`  有報CSV ${done}/${entries.length}`);
  });
  return out;
}

