// EDINET API v2（公式仕様書 ESE140206 Version 2 で確認）
//  - 書類一覧: GET https://api.edinet-fsa.go.jp/api/v2/documents.json?date=YYYY-MM-DD&type=2&Subscription-Key=KEY
//  - 書類取得: GET https://api.edinet-fsa.go.jp/api/v2/documents/{docID}?type=5&Subscription-Key=KEY （CSV は ZIP）
//  - エラー時も HTTP 200 のことがあり、書類一覧は JSON の metadata.status、
//    認証エラー(401)・429 は {"StatusCode":401,...} 形式。書類取得は Content-Type で成否を判定する。
import { unzipSync } from "fflate";
import { HttpError, type HttpClient } from "../http";
import { decodeUtf16Csv } from "./xbrlCsv";

const BASE = "https://api.edinet-fsa.go.jp/api/v2";

/** HTTP 401 も認証エラーとして扱う（仕様書は 200 + JSON の形も示している） */
async function getOrAuthError(http: HttpClient, url: string): Promise<Response> {
  try {
    return await http.get(url);
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) throw new EdinetAuthError();
    throw e;
  }
}
/** 書類種別コード 120 = 有価証券報告書（仕様書の書類種別コード表） */
const DOC_TYPE_ANNUAL_REPORT = "120";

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
}

/** base（含む）から days 日遡った範囲の平日（YYYY-MM-DD）を新しい順に返す。UTC 基準 */
export function weekdaysBack(base: Date, days: number): string[] {
  const out: string[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() - i));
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
  periodEnd?: string | null;
  submitDateTime?: string | null;
  csvFlag?: string | null;
  withdrawalStatus?: string | null;
}

export async function listAnnualReports(http: HttpClient, apiKey: string, date: string): Promise<AnnualReportRef[]> {
  const url = `${BASE}/documents.json?date=${date}&type=2&Subscription-Key=${encodeURIComponent(apiKey)}`;
  const res = await getOrAuthError(http, url);
  const body = (await res.json()) as {
    StatusCode?: number;
    message?: string;
    metadata?: { status?: string; message?: string };
    results?: RawResult[];
  };
  if (body.StatusCode === 401) throw new EdinetAuthError();
  if (body.StatusCode !== undefined) throw new Error(`EDINET API エラー ${body.StatusCode}: ${body.message ?? ""}`);
  const status = body.metadata?.status;
  if (status !== "200") throw new Error(`EDINET 書類一覧 ${date}: status ${status} ${body.metadata?.message ?? ""}`);

  const out: AnnualReportRef[] = [];
  for (const r of body.results ?? []) {
    if (r.docTypeCode !== DOC_TYPE_ANNUAL_REPORT) continue;
    if (r.csvFlag !== "1") continue; // CSV 有無フラグ
    if (r.withdrawalStatus !== "0") continue; // 取下げ区分（0=通常）
    if (!r.docID || !r.edinetCode || !r.submitDateTime) continue;
    out.push({ docId: r.docID, edinetCode: r.edinetCode, periodEnd: r.periodEnd ?? null, submittedAt: r.submitDateTime });
  }
  return out;
}

export function pickLatestPerCompany(refs: AnnualReportRef[]): Map<string, AnnualReportRef> {
  const m = new Map<string, AnnualReportRef>();
  for (const r of refs) {
    const cur = m.get(r.edinetCode);
    if (!cur || r.submittedAt > cur.submittedAt) m.set(r.edinetCode, r);
  }
  return m;
}

/** 書類取得 API type=5 → ZIP 内の有報CSV を UTF-16LE として復号した文字列 */
export async function fetchCsvText(http: HttpClient, apiKey: string, docId: string): Promise<string> {
  const url = `${BASE}/documents/${encodeURIComponent(docId)}?type=5&Subscription-Key=${encodeURIComponent(apiKey)}`;
  const res = await getOrAuthError(http, url);
  const ctype = res.headers.get("content-type") ?? "";
  if (ctype.includes("json")) {
    const body = (await res.json()) as { StatusCode?: number; metadata?: { status?: string; message?: string }; message?: string };
    if (body.StatusCode === 401) throw new EdinetAuthError();
    throw new Error(`EDINET 書類取得 ${docId}: ${body.metadata?.status ?? body.StatusCode} ${body.metadata?.message ?? body.message ?? ""}`);
  }
  const files = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const names = Object.keys(files).filter((n) => n.toLowerCase().endsWith(".csv"));
  // 未確認: ZIP 内の CSV ファイル名（XBRL_TO_CSV/jpcrp030000-asr-… .csv を想定）。
  // 該当名がなければ監査報告書(jpaud)以外で最大のCSVを使う。
  const name =
    names.find((n) => n.includes("jpcrp030000-asr")) ??
    names.filter((n) => !n.includes("jpaud")).sort((a, b) => files[b]!.length - files[a]!.length)[0];
  if (!name) throw new Error(`EDINET 書類 ${docId} の ZIP に CSV がありません`);
  return decodeUtf16Csv(files[name]!);
}
