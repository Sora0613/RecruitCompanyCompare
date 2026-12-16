import { describe, expect, it } from "vitest";
import type { HttpClient } from "./http";
import { HttpError } from "./http";
import { fetchGbizLocation, parseGbizResponse } from "./gbiz";

describe("parseGbizResponse", () => {
  it("本社所在地から都道府県を取る", () => {
    const r = parseGbizResponse({ "hojin-infos": [{ corporate_number: "1180301018771", location: "愛知県豊田市トヨタ町１番地" }] });
    expect(r).toEqual({ prefecture: "愛知県" });
  });

  it("location がなければ null", () => {
    expect(parseGbizResponse({ "hojin-infos": [{ corporate_number: "1" }] })).toEqual({ prefecture: null });
  });

  it("hojin-infos が空なら null", () => {
    expect(parseGbizResponse({ "hojin-infos": [] })).toEqual({ prefecture: null });
    expect(parseGbizResponse({})).toEqual({ prefecture: null });
    expect(parseGbizResponse(null)).toEqual({ prefecture: null });
  });
});

describe("fetchGbizLocation", () => {
  it("v2 の基本情報エンドポイント（/workplace ではない）をトークン付きヘッダで呼ぶ", async () => {
    const calls: { url: string; headers?: Record<string, string> }[] = [];
    const http: HttpClient = {
      async get(url, headers) {
        calls.push({ url, headers });
        return new Response(JSON.stringify({ "hojin-infos": [{ location: "大阪府大阪市" }] }));
      },
    };
    const r = await fetchGbizLocation(http, "TOKEN", "1234567890123");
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
    expect(await fetchGbizLocation(http, "T", "1")).toEqual({ prefecture: null });
  });

  it("401 は例外のまま（トークン不正で全件失敗しているのに気付けるように）", async () => {
    const http: HttpClient = {
      async get(url) {
        throw new HttpError(401, url);
      },
    };
    await expect(fetchGbizLocation(http, "T", "1")).rejects.toBeInstanceOf(HttpError);
  });
});
