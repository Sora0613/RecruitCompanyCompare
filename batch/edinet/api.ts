// EDINET API v2（公式仕様書 ESE140206 Version 2 で確認）
//  - 書類一覧: GET https://api.edinet-fsa.go.jp/api/v2/documents.json?date=YYYY-MM-DD&type=2&Subscription-Key=KEY
//  - 書類取得: GET https://api.edinet-fsa.go.jp/api/v2/documents/{docID}?type=5&Subscription-Key=KEY （CSV は ZIP）
//  - エラー時も HTTP 200 のことがあり、書類一覧は JSON の metadata.status、
//    認証エラー(401)・429 は {"StatusCode":401,...} 形式。書類取得は Content-Type で成否を判定する。
import { HttpError, type HttpClient } from "../http";
import { toJstShifted } from "../time";
import { MAX_UNZIP_BYTES, unzipCsv } from "../zip";
import { decodeUtf16Csv } from "./xbrlCsv";

const BASE = "https://api.edinet-fsa.go.jp/api/v2";

/** 本文に書かれる一時エラー（429・5xx）の再試行設定 */
export interface RetryOptions {
  sleep?: (ms: number) => Promise<void>;
  /** 再試行回数の上限（最初の1回は含まない） */
  maxRetries?: number;
  backoffBaseMs?: number;
  /** ZIP 内 CSV の展開サイズ上限（バイト） */
  maxUnzipBytes?: number;
}

/** HTTP 200 の本文で返される一時エラー（429 / 5xx）。バックオフ再試行の対象 */
class TransientBodyError extends Error {}

function isTransientStatus(code: number | string | undefined): boolean {
  const n = typeof code === "string" ? Number(code) : code;
  return n !== undefined && Number.isInteger(n) && (n === 429 || n >= 500);
}

async function withBodyRetry<T>(opts: RetryOptions, fn: () => Promise<T>): Promise<T> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const maxRetries = opts.maxRetries ?? 3;
  const base = opts.backoffBaseMs ?? 1000;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      if (!(e instanceof TransientBodyError) || attempt >= maxRetries) throw e;
      await sleep(base * 2 ** attempt);
    }
  }
}

/** HTTP 401 も認証エラーとして扱う（仕様書は 200 + JSON の形も示している） */
async function getOrAuthError(http: HttpClient, url: string): Promise<Response> {
  try {
    return await http.get(url);
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) throw new EdinetAuthError();
    throw e;
  }
}
/** 書類種別コード（仕様書 ESE140206 の書類種別コード表）: 120 = 有価証券報告書、030 = 有価証券届出書 */
const DOC_TYPE_ANNUAL_REPORT = "120";
const DOC_TYPE_REGISTRATION_STATEMENT = "030";
/** 府令コード: 010 = 企業内容等の開示に関する内閣府令。投資信託など（特定有価証券）の同名の報告書を除外する */
const ORDINANCE_CORPORATE_DISCLOSURE = "010";

export type EdinetDocType = "annualReport" | "registrationStatement";

export class EdinetAuthError extends Error {
  constructor(message = "EDINET APIキーが無効です（EDINET_API_KEY を確認してください）") {
    super(message);
    this.name = "EdinetAuthError";
  }
}

export interface AnnualReportRef {
  docId: string;
  edinetCode: string;
  periodEnd: string | null;
  /** 提出日時 "YYYY-MM-DD HH:mm" */
  submittedAt: string;
  docType: EdinetDocType;
}

/** base（含む）から days 日遡った範囲の平日（YYYY-MM-DD）を新しい順に返す。JST 基準 */
export function weekdaysBack(base: Date, days: number): string[] {
  const out: string[] = [];
  const jst = toJstShifted(base); // EDINET の提出日は日本時間
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate() - i));
    const dow = d.getUTCDay();
    if (dow === 0 || dow === 6) continue;
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

interface RawResult {
  docID?: string;
  edinetCode?: string | null;
  docTypeCode?: string | null;
  ordinanceCode?: string | null;
  periodEnd?: string | null;
  submitDateTime?: string | null;
  csvFlag?: string | null;
  withdrawalStatus?: string | null;
}

export async function listAnnualReports(http: HttpClient, apiKey: string, date: string, retry: RetryOptions = {}): Promise<AnnualReportRef[]> {
  const url = `${BASE}/documents.json?date=${date}&type=2&Subscription-Key=${encodeURIComponent(apiKey)}`;
  const body = await withBodyRetry(retry, async () => {
    const res = await getOrAuthError(http, url);
    const b = (await res.json()) as {
      StatusCode?: number;
      message?: string;
      metadata?: { status?: string; message?: string };
      results?: RawResult[];
    };
    if (b.StatusCode === 401) throw new EdinetAuthError();
    if (b.StatusCode !== undefined) {
      const msg = `EDINET API エラー ${b.StatusCode}: ${b.message ?? ""}`;
      throw isTransientStatus(b.StatusCode) ? new TransientBodyError(msg) : new Error(msg);
    }
    const status = b.metadata?.status;
    if (status !== "200") {
      const msg = `EDINET 書類一覧 ${date}: status ${status} ${b.metadata?.message ?? ""}`;
      throw isTransientStatus(status) ? new TransientBodyError(msg) : new Error(msg);
    }
    return b;
  });

  const out: AnnualReportRef[] = [];
  for (const r of body.results ?? []) {
    const docType: EdinetDocType | null =
      r.docTypeCode === DOC_TYPE_ANNUAL_REPORT ? "annualReport" : r.docTypeCode === DOC_TYPE_REGISTRATION_STATEMENT ? "registrationStatement" : null;
    if (!docType) continue;
    if (r.ordinanceCode !== ORDINANCE_CORPORATE_DISCLOSURE) continue;
    if (r.csvFlag !== "1") continue; // CSV 有無フラグ
    if (r.withdrawalStatus !== "0") continue; // 取下げ区分（0=通常）
    if (!r.docID || !r.edinetCode || !r.submitDateTime) continue;
    out.push({ docId: r.docID, edinetCode: r.edinetCode, periodEnd: r.periodEnd ?? null, submittedAt: r.submitDateTime, docType });
  }
  return out;
}

/** 会社ごとに最新の1件。有報が1件でもあれば有報を優先し、なければ最新の有価証券届出書 */
export function pickLatestPerCompany(refs: AnnualReportRef[]): Map<string, AnnualReportRef> {
  const m = new Map<string, AnnualReportRef>();
  const better = (a: AnnualReportRef, cur: AnnualReportRef): boolean =>
    a.docType !== cur.docType ? a.docType === "annualReport" : a.submittedAt > cur.submittedAt;
  for (const r of refs) {
    const cur = m.get(r.edinetCode);
    if (!cur || better(r, cur)) m.set(r.edinetCode, r);
  }
  return m;
}

/** 書類取得 API type=5 → ZIP 内の有報CSV を UTF-16LE として復号した文字列 */
export async function fetchCsvText(http: HttpClient, apiKey: string, docId: string, retry: RetryOptions = {}): Promise<string> {
  const url = `${BASE}/documents/${encodeURIComponent(docId)}?type=5&Subscription-Key=${encodeURIComponent(apiKey)}`;
  const bytes = await withBodyRetry(retry, async () => {
    const res = await getOrAuthError(http, url);
    const ctype = res.headers.get("content-type") ?? "";
    if (ctype.includes("json")) {
      const body = (await res.json()) as { StatusCode?: number; metadata?: { status?: string; message?: string }; message?: string };
      if (body.StatusCode === 401) throw new EdinetAuthError();
      const code = body.metadata?.status ?? body.StatusCode;
      const msg = `EDINET 書類取得 ${docId}: ${code} ${body.metadata?.message ?? body.message ?? ""}`;
      throw isTransientStatus(code) ? new TransientBodyError(msg) : new Error(msg);
    }
    return new Uint8Array(await res.arrayBuffer());
  });
  const files = unzipCsv(bytes, retry.maxUnzipBytes ?? MAX_UNZIP_BYTES);
  const names = Object.keys(files);
  // 未確認: ZIP 内の CSV ファイル名（XBRL_TO_CSV/jpcrp030000-asr-… .csv を想定）。
  // 有報は jpcrp030000-asr、有価証券届出書は jpcrp020000-srs（サンプルインスタンスのファイル名で確認）。
  // 該当名がなければ監査報告書(jpaud)以外で最大のCSVを使う。
  const name =
    names.find((n) => n.includes("jpcrp030000-asr") || n.includes("jpcrp020000-srs")) ??
    names.filter((n) => !n.includes("jpaud")).sort((a, b) => files[b]!.length - files[a]!.length)[0];
  if (!name) throw new Error(`EDINET 書類 ${docId} の ZIP に CSV がありません`);
  return decodeUtf16Csv(files[name]!);
}
