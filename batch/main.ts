// データ収集バッチ。`npm run batch` で public/data/companies.json を生成する。
//   必要な環境変数: EDINET_API_KEY（必須）, GBIZINFO_API_TOKEN（未設定なら gBizINFO はスキップ）
//   任意: BATCH_LIMIT=件数（動作確認用。会社数を絞る。絞った場合は安全装置のため書き込まない）
// EDINET 系・gBizINFO・厚労省は別ホストなので並行して取得する（各ホスト内は同時実行数とリクエスト間隔を制限）。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Dataset } from "../src/core/types";
import { buildDataset } from "./build";
import { parseBatchLimit } from "./config";
import { EdinetAuthError, pickLatestPerCompany, weekdaysBack, type EdinetDocType } from "./edinet/api";
import { collectFacts, collectReportRefs } from "./edinet/collect";
import { fetchCodeList, type CodeListEntry } from "./edinet/codelist";
import type { EdinetFacts } from "./edinet/xbrlCsv";
import { errorMessage } from "./errors";
import { fetchGbizLocation, type GbizResult } from "./gbiz";
import { checkAgainstPrevious, summarizeDataset, type DatasetSummary } from "./guard";
import { createHttpClient, HttpError, type HttpClient } from "./http";
import { fetchMhlwData, type MhlwData } from "./mhlw/fetchPdf";
import { mapPool } from "./pool";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = resolve(ROOT, "public/data/companies.json");
const CACHE_DIR = resolve(ROOT, "batch/.cache");
const EDINET_CACHE_DIR = resolve(CACHE_DIR, "edinet");
/** 有報は遅くとも事業年度末から3か月程度で提出される。決算期ずれも含め約15か月分を見る */
const LOOKBACK_DAYS = 460;
/** ホストごとの同時実行数 */
const CONCURRENCY_PER_HOST = 3;
/** 同一ホストへのリクエスト間隔（ms） */
const MIN_INTERVAL_MS = 300;
/** gBizINFO の進捗ログ間隔（件） */
const GBIZ_LOG_EVERY = 200;

type EdinetMap = Map<string, { docId: string; periodEnd: string | null; docType: EdinetDocType; facts: EdinetFacts }>;

function log(msg: string) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function fail(msg: string): never {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

/** EDINET: 書類一覧 → 会社ごとの最新の有報 → CSV から値を抽出（docID ごとにキャッシュ） */
async function collectEdinet(http: HttpClient, apiKey: string, codelist: CodeListEntry[], now: Date): Promise<EdinetMap> {
  const targets = new Set(codelist.map((e) => e.edinetCode));
  const dates = weekdaysBack(now, LOOKBACK_DAYS);
  log(`書類一覧を ${dates.length} 日分取得`);
  let listed;
  try {
    listed = await collectReportRefs({ http, apiKey, dates, targets, concurrency: CONCURRENCY_PER_HOST, log });
  } catch (e) {
    if (e instanceof EdinetAuthError) fail(e.message);
    throw e;
  }
  if (listed.failedDates.length > 0) fail(`書類一覧を取得できない日があります（${listed.failedDates.length}/${dates.length} 日: ${listed.failedDates.join(", ")}）`);
  const latest = pickLatestPerCompany(listed.refs);
  const fallback = [...latest.values()].filter((r) => r.docType === "registrationStatement").length;
  log(`有価証券報告書が見つかった会社 ${latest.size - fallback} 社（有報なしで有価証券届出書を使う会社 ${fallback} 社）`);

  try {
    const r = await collectFacts({ http, apiKey, refs: latest, cacheDir: EDINET_CACHE_DIR, concurrency: CONCURRENCY_PER_HOST, log });
    log(`有報CSV: 取得 ${r.facts.size} 社（キャッシュ利用 ${r.cacheHits}）/ 失敗 ${r.failures}`);
    return r.facts;
  } catch (e) {
    if (e instanceof EdinetAuthError) fail(e.message);
    throw e;
  }
}

/** gBizINFO: 法人番号ごとに本社所在地（都道府県の補完用）を取得（トークン未設定なら空） */
async function collectGbiz(http: HttpClient, token: string | undefined, codelist: CodeListEntry[]): Promise<Map<string, GbizResult>> {
  const gbiz = new Map<string, GbizResult>();
  if (!token) {
    log("GBIZINFO_API_TOKEN が未設定のため gBizINFO（都道府県の補完）をスキップします");
    return gbiz;
  }
  const entries = codelist.filter((e) => e.corporateNumber);
  let done = 0;
  await mapPool(entries, CONCURRENCY_PER_HOST, async (e) => {
    try {
      gbiz.set(e.edinetCode, await fetchGbizLocation(http, token, e.corporateNumber!));
    } catch (err) {
      if (err instanceof HttpError && (err.status === 401 || err.status === 403)) fail("gBizINFO のトークンが無効です（GBIZINFO_API_TOKEN を確認）");
      log(`gBizINFO ${e.edinetCode} の取得に失敗: ${errorMessage(err)}`);
    }
    if (++done % GBIZ_LOG_EVERY === 0) log(`  gBizINFO ${done}/${entries.length}`);
  });
  return gbiz;
}

/** 厚労省の公表事案PDF（取れない/0件ならデータを出さない：「違反なし」と誤表示しないため） */
async function collectMhlw(http: HttpClient): Promise<MhlwData> {
  log("厚労省の公表事案PDFを取得");
  mkdirSync(CACHE_DIR, { recursive: true });
  const mhlw = await fetchMhlwData(http, (bytes) => writeFileSync(resolve(CACHE_DIR, "mhlw.pdf"), bytes));
  log(`公表事案 ${mhlw.cases.length} 件（掲載日 ${mhlw.asOf}）`);
  if (mhlw.cases.length === 0) fail("公表事案PDFから事案を1件も取り出せませんでした（PDFの形式が変わった可能性）");
  return mhlw;
}

/** 前回の companies.json の要約。無い・壊れている・サンプルデータなら null */
function loadPreviousSummary(): DatasetSummary | null {
  if (!existsSync(OUTPUT)) return null;
  try {
    const prev = JSON.parse(readFileSync(OUTPUT, "utf8")) as Dataset;
    return prev.isMock ? null : summarizeDataset(prev);
  } catch {
    return null;
  }
}

/** 安全装置を通ったときだけ書き込む */
function guardAndWrite(dataset: Dataset): void {
  const verdict = checkAgainstPrevious(loadPreviousSummary(), summarizeDataset(dataset));
  if (!verdict.ok) fail(`${verdict.reason}。companies.json は更新しません`);
  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, JSON.stringify(dataset));
  log(`${OUTPUT} を更新しました`);
}

async function main() {
  const edinetKey = process.env.EDINET_API_KEY;
  if (!edinetKey) fail("環境変数 EDINET_API_KEY が未設定です");
  let limit: number | null;
  try {
    limit = parseBatchLimit(process.env.BATCH_LIMIT);
  } catch (e) {
    fail(errorMessage(e));
  }
  const gbizToken = process.env.GBIZINFO_API_TOKEN;
  const http = createHttpClient({ minIntervalMs: MIN_INTERVAL_MS });
  const now = new Date();

  log("EDINETコードリストを取得");
  let codelist = await fetchCodeList(http);
  if (limit) codelist = codelist.slice(0, limit);
  log(`上場企業 ${codelist.length} 社`);

  // EDINET・gBizINFO・厚労省は別ホスト。並行して取得する
  const [edinet, gbiz, mhlw] = await Promise.all([collectEdinet(http, edinetKey, codelist, now), collectGbiz(http, gbizToken, codelist), collectMhlw(http)]);

  const dataset = buildDataset({ codelist, edinet, gbiz, mhlw, now });
  const matched = dataset.companies.filter((c) => c.violations.length > 0).length;
  log(`会社 ${dataset.companies.length} 社 / 有報の値あり ${edinet.size} 社 / 公表事案あり ${matched} 社`);

  if (limit) {
    // 本番の companies.json は上書きせず、確認用に別ファイルへ書き出す（batch/.cache は git 管理外）
    const previewPath = resolve("batch/.cache/companies.preview.json");
    mkdirSync(dirname(previewPath), { recursive: true });
    writeFileSync(previewPath, JSON.stringify(dataset, null, 2) + "\n");
    log(`BATCH_LIMIT 指定のため本番データは更新しません。確認用に ${previewPath} へ書き出しました`);
    return;
  }
  guardAndWrite(dataset);
}

main().catch((e) => fail(e instanceof Error ? (e.stack ?? e.message) : String(e)));
