// gBizINFO REST API v2（Swagger の api-docs https://api.info.gbiz.go.jp/hojin/v3/api-docs/v2 で確認（2026-12-16））
//  - GET https://api.info.gbiz.go.jp/hojin/v2/hojin/{corporate_number}  ヘッダ X-hojinInfo-api-token
//  - レスポンス hojin-infos[0].location（本社所在地）から都道府県を取る。用途はコードリストに都道府県がない会社の補完のみ。
//  - 職場情報（/workplace の残業時間など）は 2026-12 時点で全社空、有給取得率の項目も無いため使わない。
import { HttpError, type HttpClient } from "./http";
import { extractPrefecture } from "./normalize";

const BASE = "https://api.info.gbiz.go.jp/hojin/v2/hojin";

export interface GbizResult {
  prefecture: string | null;
}

export function parseGbizResponse(body: unknown): GbizResult {
  const info = ((body as { "hojin-infos"?: { location?: string }[] } | null)?.["hojin-infos"] ?? [])[0];
  return { prefecture: info?.location ? extractPrefecture(info.location) : null };
}

export async function fetchGbizLocation(http: HttpClient, token: string, corporateNumber: string): Promise<GbizResult> {
  try {
    const res = await http.get(`${BASE}/${encodeURIComponent(corporateNumber)}`, {
      "X-hojinInfo-api-token": token,
      Accept: "application/json",
    });
    return parseGbizResponse(await res.json());
  } catch (e) {
    if (e instanceof HttpError && e.status === 404) return { prefecture: null };
    throw e;
  }
}
