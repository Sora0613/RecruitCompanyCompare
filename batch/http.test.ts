import { describe, expect, it, vi } from "vitest";
import { createHttpClient, HttpError } from "./http";

function res(status: number, body = "ok"): Response {
  return new Response(body, { status });
}

describe("createHttpClient", () => {
  it("成功時はそのまま返し、User-Agent を付ける（個人情報なし）", async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => res(200));
    const sleep = vi.fn(async () => {});
    const c = createHttpClient({ fetch: fetchFn, sleep, delayMs: 300 });
    const r = await c.get("https://example.com/a", { "X-Test": "1" });
    expect(r.status).toBe(200);
    const init = fetchFn.mock.calls[0]![1] as RequestInit;
    const h = init.headers as Record<string, string>;
    expect(h["User-Agent"]).toMatch(/recruit-check-batch/);
    expect(h["X-Test"]).toBe("1");
  });

  it("リクエスト間に待機を入れる", async () => {
    const sleep = vi.fn(async () => {});
    const c = createHttpClient({ fetch: async () => res(200), sleep, delayMs: 300 });
    await c.get("https://example.com/1");
    await c.get("https://example.com/2");
    expect(sleep).toHaveBeenCalledWith(300);
    expect(sleep.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("429/5xx は指数バックオフで最大3回リトライして成功する", async () => {
    const seq = [res(429), res(500), res(503), res(200)];
    const fetchFn = vi.fn(async () => seq.shift()!);
    const waits: number[] = [];
    const c = createHttpClient({ fetch: fetchFn, sleep: async (ms) => void waits.push(ms), delayMs: 0 });
    const r = await c.get("https://example.com/x");
    expect(r.status).toBe(200);
    expect(fetchFn).toHaveBeenCalledTimes(4);
    const backoffs = waits.filter((w) => w > 0);
    expect(backoffs[1]!).toBeGreaterThan(backoffs[0]!);
    expect(backoffs[2]!).toBeGreaterThan(backoffs[1]!);
  });

  it("リトライを使い切ったら HttpError", async () => {
    const fetchFn = vi.fn(async () => res(500));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, delayMs: 0 });
    await expect(c.get("https://example.com/x")).rejects.toBeInstanceOf(HttpError);
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it("404 などはリトライせず HttpError（status を持つ）", async () => {
    const fetchFn = vi.fn(async () => res(404));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, delayMs: 0 });
    await expect(c.get("https://example.com/x")).rejects.toMatchObject({ status: 404 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("ネットワーク例外もリトライする", async () => {
    let n = 0;
    const fetchFn = vi.fn(async () => {
      if (n++ < 1) throw new TypeError("network");
      return res(200);
    });
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, delayMs: 0 });
    expect((await c.get("https://example.com/x")).status).toBe(200);
  });
});

import { afterEach } from "vitest";
import { redactUrl } from "./http";

describe("redactUrl", () => {
  it("Subscription-Key の値を伏せ、他のクエリは残す", () => {
    expect(redactUrl("https://x/api?date=2026-01-01&Subscription-Key=SECRET&type=2")).toBe(
      "https://x/api?date=2026-01-01&Subscription-Key=***&type=2",
    );
  });
  it("大文字小文字を区別しない", () => {
    expect(redactUrl("https://x/?subscription-key=SECRET")).toBe("https://x/?subscription-key=***");
  });
  it("キーがなければそのまま", () => {
    expect(redactUrl("https://x/a?b=1")).toBe("https://x/a?b=1");
  });
  it("キーが空でも落ちない", () => {
    expect(redactUrl("https://x/?Subscription-Key=")).toBe("https://x/?Subscription-Key=***");
  });
});

describe("createHttpClient（エラー時のキー秘匿・上限・既定値）", () => {
  const KEY_URL = "https://x/api?Subscription-Key=SECRET";
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("HttpError のメッセージに API キーが出ない", async () => {
    const c = createHttpClient({ fetch: async () => res(404), sleep: async () => {}, delayMs: 0 });
    const e = (await c.get(KEY_URL).catch((x) => x)) as HttpError;
    expect(e.message).not.toContain("SECRET");
    expect(e.message).toContain("***");
  });
  it("リトライ上限到達時のエラー（5xx）にも API キーが出ない", async () => {
    const c = createHttpClient({ fetch: async () => res(503), sleep: async () => {}, delayMs: 0 });
    const e = (await c.get(KEY_URL).catch((x) => x)) as HttpError;
    expect(e).toBeInstanceOf(HttpError);
    expect(e.status).toBe(503);
    expect(e.message).not.toContain("SECRET");
  });
  it("ネットワーク例外が続いて上限到達したらキーを伏せた Error を投げる", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("boom");
    });
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, delayMs: 0 });
    const e = (await c.get(KEY_URL).catch((x) => x)) as Error;
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(e.message).toMatch(/network error/);
    expect(e.message).toContain("boom");
    expect(e.message).not.toContain("SECRET");
  });
  it("maxRetries=0 なら1回で諦める", async () => {
    const fetchFn = vi.fn(async () => res(500));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, delayMs: 0, maxRetries: 0 });
    await expect(c.get("https://x/")).rejects.toMatchObject({ status: 500 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
  it("バックオフは base * 2^(n-1)", async () => {
    const waits: number[] = [];
    const c = createHttpClient({
      fetch: async () => res(500),
      sleep: async (ms) => void waits.push(ms),
      delayMs: 0,
      backoffBaseMs: 100,
      maxRetries: 3,
    });
    await c.get("https://x/").catch(() => {});
    expect(waits.filter((w) => w > 0)).toEqual([100, 200, 400]);
  });
  it("429 のあと成功すれば返す", async () => {
    const seq = [res(429), res(200)];
    const c = createHttpClient({ fetch: async () => seq.shift()!, sleep: async () => {}, delayMs: 0 });
    expect((await c.get("https://x/")).status).toBe(200);
  });
  it("fetch 未指定ならグローバル fetch を User-Agent 付きで使い、既定の sleep（setTimeout）で待つ", async () => {
    vi.useFakeTimers();
    const g = vi.fn(async (_u: string, _i?: RequestInit) => res(200));
    vi.stubGlobal("fetch", g);
    const c = createHttpClient({ delayMs: 50 });
    const p = c.get("https://x/");
    await vi.advanceTimersByTimeAsync(50);
    expect((await p).status).toBe(200);
    expect(g).toHaveBeenCalledTimes(1);
    expect(((g.mock.calls[0]![1] as RequestInit).headers as Record<string, string>)["User-Agent"]).toMatch(/recruit-check-batch/);
  });
  it("userAgent を差し替えられ、呼び出し側ヘッダが優先される", async () => {
    const fetchFn = vi.fn(async (_u: string, _i?: RequestInit) => res(200));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, delayMs: 0, userAgent: "UA1" });
    await c.get("https://x/", { "User-Agent": "UA2" });
    expect((fetchFn.mock.calls[0]![1]!.headers as Record<string, string>)["User-Agent"]).toBe("UA2");
  });
});
