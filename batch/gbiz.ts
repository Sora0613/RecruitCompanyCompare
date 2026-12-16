// gBizINFO REST API v2（Swagger の api-docs https://api.info.gbiz.go.jp/hojin/v3/api-docs/v2 で確認（2026-12-16））
//  - GET https://api.info.gbiz.go.jp/hojin/v2/hojin/{corporate_number}  ヘッダ X-hojinInfo-api-token
//  - レスポンス hojin-infos[0]: location（本社所在地）、workplace_info.base_infos.month_average_predetermined_overtime_hours（月平均所定外労働時間）
//  - 注意: 職場情報の項目一覧（base_infos / compatibility_of_childcare_and_work / women_activity_infos）に
//    「有給休暇取得率」に当たる項目は存在しない。そのため paidLeaveRate は常に null になる。
import { HttpError, type HttpClient } from "./http";
import { extractPrefecture } from "./normalize";

const BASE = "https://api.info.gbiz.go.jp/hojin/v2/hojin";

export interface GbizResult {
  prefecture: string | null;
  overtimeHoursPerMonth: number | null;
  hasWorkplaceInfo: boolean;
}

const EMPTY: GbizResult = { prefecture: null, overtimeHoursPerMonth: null, hasWorkplaceInfo: false };

interface RawInfo {
  location?: string;
  workplace_info?: { base_infos?: { month_average_predetermined_overtime_hours?: unknown } };
}

/** 数値、または数値文字列（"12.5"）を受ける。負数・非数は null */
function parseOvertime(raw: unknown): number | null {
  const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\s*\d+(\.\d+)?\s*$/.test(raw) ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function parseGbizResponse(body: unknown): GbizResult {
  const info = ((body as { "hojin-infos"?: RawInfo[] } | null)?.["hojin-infos"] ?? [])[0];
  if (!info) return { ...EMPTY };
  const raw = info.workplace_info?.base_infos?.month_average_predetermined_overtime_hours;
  const overtime = parseOvertime(raw);
  return {
    prefecture: info.location ? extractPrefecture(info.location) : null,
    overtimeHoursPerMonth: overtime,
    hasWorkplaceInfo: info.workplace_info !== undefined,
  };
}

export async function fetchGbizWorkplace(http: HttpClient, token: string, corporateNumber: string): Promise<GbizResult> {
  try {
    const res = await http.get(`${BASE}/${encodeURIComponent(corporateNumber)}`, {
      "X-hojinInfo-api-token": token,
      Accept: "application/json",
    });
    return parseGbizResponse(await res.json());
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return { ...EMPTY };
    throw e;
  }
}
