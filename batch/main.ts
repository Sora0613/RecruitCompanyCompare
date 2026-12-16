// データ収集バッチ。`npm run batch` で public/data/companies.json を生成する。
//   必要な環境変数: EDINET_API_KEY（必須）, GBIZINFO_API_TOKEN（未設定なら gBizINFO はスキップ）
//   任意: BATCH_LIMIT=件数（動作確認用。会社数を絞る。絞った場合は安全装置のため書き込まない）
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Dataset } from "../src/core/types";
import { buildDataset } from "./build";
import { EdinetAuthError, fetchCsvText, listAnnualReports, pickLatestPerCompany, weekdaysBack, type AnnualReportRef } from "./edinet/api";
import { fetchCodeList } from "./edinet/codelist";
import { extractFacts, type EdinetFacts } from "./edinet/xbrlCsv";
import { fetchGbizWorkplace, type GbizResult } from "./gbiz";
import { checkCompanyCount, checkCoverage } from "./guard";
import { createHttpClient, HttpError } from "./http";
import { fetchMhlwData } from "./mhlw/fetchPdf";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = resolve(ROOT, "public/data/companies.json");
const CACHE = resolve(ROOT, "batch/.cache");
/** 有報は遅くとも事業年度末から3か月程度で提出される。決算期ずれも含め約15か月分を見る */
const LOOKBACK_DAYS = 460;

function log(msg: string) {
  console.log(`[${new Date().toISOString()}] ${msg}`);
}

function fail(msg: string): never {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}

async function main() {
  const edinetKey = process.env.EDINET_API_KEY;
  if (!edinetKey) fail("環境変数 EDINET_API_KEY が未設定です");
  const gbizToken = process.env.GBIZINFO_API_TOKEN;
  if (!gbizToken) log("GBIZINFO_API_TOKEN が未設定のため gBizINFO（残業時間・都道府県の補完）をスキップします");
  const limit = process.env.BATCH_LIMIT ? Number(process.env.BATCH_LIMIT) : null;

  const http = createHttpClient({ delayMs: 300 });
  const now = new Date();

  // 1. EDINET コードリスト
  log("EDINETコードリストを取得");
  let codelist = await fetchCodeList(http);
  if (limit) codelist = codelist.slice(0, limit);
  log(`上場企業 ${codelist.length} 社`);
  const targets = new Set(codelist.map((e) => e.edinetCode));

  // 2. EDINET 書類一覧 → 会社ごとに最新の有報
  const dates = weekdaysBack(now, LOOKBACK_DAYS);
  log(`書類一覧を ${dates.length} 日分取得`);
  const refs: AnnualReportRef[] = [];
  let listFailures = 0;
  for (const [i, date] of dates.entries()) {
    try {
      for (const r of await listAnnualReports(http, edinetKey, date)) if (targets.has(r.edinetCode)) refs.push(r);
    } catch (e) {
      if (e instanceof EdinetAuthError) fail(e.message);
      listFailures++;
      log(`書類一覧 ${date} の取得に失敗: ${(e as Error).message}`);
    }
    if ((i + 1) % 50 === 0) log(`  書類一覧 ${i + 1}/${dates.length}`);
  }
  if (listFailures > dates.length * 0.05) fail(`書類一覧の取得失敗が多すぎます（${listFailures}/${dates.length} 日）`);
  const latest = pickLatestPerCompany(refs);
  log(`有価証券報告書が見つかった会社 ${latest.size} 社`);

  // 3. 有報CSV → 値の抽出
  const edinet = new Map<string, { docId: string; periodEnd: string | null; facts: EdinetFacts }>();
  let n = 0;
  for (const [code, ref] of latest) {
    n++;
    try {
      const facts = extractFacts(await fetchCsvText(http, edinetKey, ref.docId));
      edinet.set(code, { docId: ref.docId, periodEnd: ref.periodEnd, facts });
    } catch (e) {
      if (e instanceof EdinetAuthError) fail(e.message);
      log(`有報CSV ${code} (${ref.docId}) の取得/解析に失敗: ${(e as Error).message}`);
    }
    if (n % 100 === 0) log(`  有報CSV ${n}/${latest.size}`);
  }

  // 4. gBizINFO
  const gbiz = new Map<string, GbizResult>();
  if (gbizToken) {
    let m = 0;
    for (const e of codelist) {
      if (!e.corporateNumber) continue;
      m++;
      try {
        gbiz.set(e.edinetCode, await fetchGbizWorkplace(http, gbizToken, e.corporateNumber));
      } catch (err) {
        if (err instanceof HttpError && (err.status === 401 || err.status === 403)) fail("gBizINFO のトークンが無効です（GBIZINFO_API_TOKEN を確認）");
        log(`gBizINFO ${e.edinetCode} の取得に失敗: ${(err as Error).message}`);
      }
      if (m % 200 === 0) log(`  gBizINFO ${m}/${codelist.length}`);
    }
  }

  // 5. 厚労省 公表事案PDF（取れない/0件ならデータを出さない：「違反なし」と誤表示しないため）
  log("厚労省の公表事案PDFを取得");
  mkdirSync(CACHE, { recursive: true });
  const mhlw = await fetchMhlwData(http, (bytes) => writeFileSync(resolve(CACHE, "mhlw.pdf"), bytes));
  log(`公表事案 ${mhlw.cases.length} 件（掲載日 ${mhlw.asOf}）`);
  if (mhlw.cases.length === 0) fail("公表事案PDFから事案を1件も取り出せませんでした（PDFの形式が変わった可能性）");

  // 6. 結合
  const dataset = buildDataset({ codelist, edinet, gbiz, mhlw, now });
  const matched = dataset.companies.filter((c) => c.violations.length > 0).length;
  log(`会社 ${dataset.companies.length} 社 / 有報の値あり ${edinet.size} 社 / 公表事案あり ${matched} 社`);

  if (limit) {
    log(`BATCH_LIMIT 指定のため書き込みません（動作確認のみ）`);
    return;
  }

  // 7. 安全装置
  let previous: number | null = null;
  if (existsSync(OUTPUT)) {
    try {
      previous = (JSON.parse(readFileSync(OUTPUT, "utf8")) as Dataset).companies.length;
    } catch {
      previous = null;
    }
  }
  const checks = [checkCompanyCount(previous, dataset.companies.length), checkCoverage(dataset.companies.length, edinet.size)];
  const bad = checks.find((c) => !c.ok);
  if (bad) fail(`${bad.reason}。companies.json は更新しません`);

  mkdirSync(dirname(OUTPUT), { recursive: true });
  writeFileSync(OUTPUT, JSON.stringify(dataset));
  log(`${OUTPUT} を更新しました`);
}

main().catch((e) => fail(e instanceof Error ? (e.stack ?? e.message) : String(e)));
