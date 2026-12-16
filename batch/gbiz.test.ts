import { describe, expect, it } from "vitest";
import type { HttpClient } from "./http";
import { HttpError } from "./http";
import { fetchGbizWorkplace, parseGbizResponse } from "./gbiz";

describe("parseGbizResponse", () => {
  it("本社所在地から都道府県、職場情報から月平均所定外労働時間を取る", () => {
    const r = parseGbizResponse({
      "hojin-infos": [
        {
          corporate_number: "1180301018771",
          location: "愛知県豊田市トヨタ町１番地",
          workplace_info: { base_infos: { month_average_predetermined_overtime_hours: 12.3, average_age: 40 } },
        },
      ],
    });
    expect(r).toEqual({ prefecture: "愛知県", overtimeHoursPerMonth: 12.3, hasWorkplaceInfo: true });
  });

  it("職場情報がなければ overtime は null（0 にしない）", () => {
    const r = parseGbizResponse({ "hojin-infos": [{ corporate_number: "1", location: "東京都千代田区" }] });
    expect(r).toEqual({ prefecture: "東京都", overtimeHoursPerMonth: null, hasWorkplaceInfo: false });
  });

  it("hojin-infos が空なら全て null", () => {
    expect(parseGbizResponse({ "hojin-infos": [] })).toEqual({ prefecture: null, overtimeHoursPerMonth: null, hasWorkplaceInfo: false });
    expect(parseGbizResponse({})).toEqual({ prefecture: null, overtimeHoursPerMonth: null, hasWorkplaceInfo: false });
  });

  it("数値文字列の残業時間も受ける", () => {
    const mk = (v: unknown) => parseGbizResponse({ "hojin-infos": [{ workplace_info: { base_infos: { month_average_predetermined_overtime_hours: v } } }] }).overtimeHoursPerMonth;
    expect(mk("12.5")).toBe(12.5);
    expect(mk(" 8 ")).toBe(8);
    expect(mk("abc")).toBeNull();
    expect(mk("")).toBeNull();
    expect(mk("-3")).toBeNull();
  });

  it("負数・非数は null", () => {
    const r = parseGbizResponse({ "hojin-infos": [{ workplace_info: { base_infos: { month_average_predetermined_overtime_hours: -1 } } }] });
    expect(r.overtimeHoursPerMonth).toBeNull();
  });
});

describe("fetchGbizWorkplace", () => {
  it("v2 の法人番号エンドポイントをトークン付きヘッダで呼ぶ", async () => {
    const calls: { url: string; headers?: Record<string, string> }[] = [];
    const http: HttpClient = {
      async get(url, headers) {
        calls.push({ url, headers });
        return new Response(JSON.stringify({ "hojin-infos": [{ location: "大阪府大阪市" }] }));
      },
    };
    const r = await fetchGbizWorkplace(http, "TOKEN", "1234567890123");
    expect(r.prefecture).toBe("大阪府");
    expect(calls[0]!.url).toBe("https://api.info.gbiz.go.jp/hojin/v2/hojin/1234567890123");
    expect(calls[0]!.headers).toEqual({ "X-hojinInfo-api-token": "TOKEN", Accept: "application/json" });
  });

  it("404 は「データなし」として null を返す", async () => {
    const http: HttpClient = {
      async get(url) {
        throw new HttpError(404, url);
      },
    };
    expect(await fetchGbizWorkplace(http, "T", "1")).toEqual({ prefecture: null, overtimeHoursPerMonth: null, hasWorkplaceInfo: false });
  });

  it("401 は例外のまま（トークン不正で全件失敗しているのに気付けるように）", async () => {
    const http: HttpClient = {
      async get(url) {
        throw new HttpError(401, url);
      },
    };
    await expect(fetchGbizWorkplace(http, "T", "1")).rejects.toBeInstanceOf(HttpError);
  });
});
