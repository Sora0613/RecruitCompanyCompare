import { describe, expect, it, vi } from "vitest";
import { createHttpClient, HttpError } from "./http";

function res(status: number, body = "ok"): Response {
  return new Response(body, { status });
}

describe("createHttpClient", () => {
  it("成功時はそのまま返し、User-Agent を付ける（個人情報なし）", async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => res(200));
    const sleep = vi.fn(async () => {});
    const c = createHttpClient({ fetch: fetchFn, sleep, minIntervalMs: 300 });
    const r = await c.get("https://example.com/a", { "X-Test": "1" });
    expect(r.status).toBe(200);
    const init = fetchFn.mock.calls[0]![1] as RequestInit;
    const h = init.headers as Record<string, string>;
    expect(h["User-Agent"]).toMatch(/recruit-check-batch/);
    expect(h["X-Test"]).toBe("1");
  });

  it("同一ホストへのリクエスト間に最小間隔を空ける（別ホストは待たない）", async () => {
    const sleeps: number[] = [];
    let t = 1000;
    const c = createHttpClient({
      fetch: async () => res(200),
      sleep: async (ms) => void sleeps.push(ms),
      now: () => t,
      minIntervalMs: 300,
    });
    await c.get("https://a.example.com/1");
    expect(sleeps).toEqual([]);
    await c.get("https://a.example.com/2");
    expect(sleeps).toEqual([300]);
    await c.get("https://b.example.com/1");
    expect(sleeps).toEqual([300]);
    t += 10_000;
    await c.get("https://a.example.com/3");
    expect(sleeps).toEqual([300]);
  });

  it("並行に呼んでもホストごとの間隔が守られる", async () => {
    const sleeps: number[] = [];
    const c = createHttpClient({ fetch: async () => res(200), sleep: async (ms) => void sleeps.push(ms), now: () => 0, minIntervalMs: 300 });
    await Promise.all([1, 2, 3].map((i) => c.get(`https://a.example.com/${i}`)));
    expect(sleeps.sort((a, b) => a - b)).toEqual([300, 600]);
  });

  it("fetch に AbortSignal（タイムアウト）を渡す", async () => {
    const fetchFn = vi.fn(async (_url: string, _init?: RequestInit) => res(200));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
    await c.get("https://example.com/a");
    expect((fetchFn.mock.calls[0]![1] as RequestInit).signal).toBeInstanceOf(AbortSignal);
  });

  it("タイムアウト（TimeoutError）は既存のリトライ経路で再試行される", async () => {
    let n = 0;
    const fetchFn = vi.fn(async () => {
      if (n++ < 2) throw new DOMException("timed out", "TimeoutError");
      return res(200);
    });
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
    expect((await c.get("https://example.com/x")).status).toBe(200);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it("redirect: manual で呼び、同一ホストのリダイレクトだけ追従する", async () => {
    const calls: { url: string; redirect?: string }[] = [];
    const c = createHttpClient({
      fetch: async (url, init) => {
        calls.push({ url, redirect: init?.redirect });
        if (url === "https://a.example.com/old") return new Response(null, { status: 302, headers: { location: "/new?x=1" } });
        return res(200, "final");
      },
      sleep: async () => {},
      minIntervalMs: 0,
    });
    const r = await c.get("https://a.example.com/old");
    expect(await r.text()).toBe("final");
    expect(calls.map((x) => x.url)).toEqual(["https://a.example.com/old", "https://a.example.com/new?x=1"]);
    expect(calls.every((x) => x.redirect === "manual")).toBe(true);
  });

  it("別ホストへのリダイレクトは追従せず HttpError（キーを含む URL を送らない）", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 301, headers: { location: "https://evil.example.net/?k=1" } }));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
    await expect(c.get("https://a.example.com/x?Subscription-Key=SECRET")).rejects.toBeInstanceOf(HttpError);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("リダイレクトのループは上限で打ち切る", async () => {
    const fetchFn = vi.fn(async () => new Response(null, { status: 302, headers: { location: "/loop" } }));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
    await expect(c.get("https://a.example.com/loop")).rejects.toBeInstanceOf(HttpError);
    expect(fetchFn.mock.calls.length).toBeLessThanOrEqual(10);
  });

  it("429/5xx は指数バックオフで最大3回リトライして成功する", async () => {
    const seq = [res(429), res(500), res(503), res(200)];
    const fetchFn = vi.fn(async () => seq.shift()!);
    const waits: number[] = [];
    const c = createHttpClient({ fetch: fetchFn, sleep: async (ms) => void waits.push(ms), minIntervalMs: 0 });
    const r = await c.get("https://example.com/x");
    expect(r.status).toBe(200);
    expect(fetchFn).toHaveBeenCalledTimes(4);
    const backoffs = waits.filter((w) => w > 0);
    expect(backoffs[1]!).toBeGreaterThan(backoffs[0]!);
    expect(backoffs[2]!).toBeGreaterThan(backoffs[1]!);
  });

  it("リトライを使い切ったら HttpError", async () => {
    const fetchFn = vi.fn(async () => res(500));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
    await expect(c.get("https://example.com/x")).rejects.toBeInstanceOf(HttpError);
    expect(fetchFn).toHaveBeenCalledTimes(4);
  });

  it("404 などはリトライせず HttpError（status を持つ）", async () => {
    const fetchFn = vi.fn(async () => res(404));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
    await expect(c.get("https://example.com/x")).rejects.toMatchObject({ status: 404 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("ネットワーク例外もリトライする", async () => {
    let n = 0;
    const fetchFn = vi.fn(async () => {
      if (n++ < 1) throw new TypeError("network");
      return res(200);
    });
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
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
    const c = createHttpClient({ fetch: async () => res(404), sleep: async () => {}, minIntervalMs: 0 });
    const e = (await c.get(KEY_URL).catch((x) => x)) as HttpError;
    expect(e.message).not.toContain("SECRET");
    expect(e.message).toContain("***");
  });
  it("リトライ上限到達時のエラー（5xx）にも API キーが出ない", async () => {
    const c = createHttpClient({ fetch: async () => res(503), sleep: async () => {}, minIntervalMs: 0 });
    const e = (await c.get(KEY_URL).catch((x) => x)) as HttpError;
    expect(e).toBeInstanceOf(HttpError);
    expect(e.status).toBe(503);
    expect(e.message).not.toContain("SECRET");
  });
  it("ネットワーク例外が続いて上限到達したらキーを伏せた Error を投げる", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("boom");
    });
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0 });
    const e = (await c.get(KEY_URL).catch((x) => x)) as Error;
    expect(fetchFn).toHaveBeenCalledTimes(4);
    expect(e.message).toMatch(/network error/);
    expect(e.message).toContain("boom");
    expect(e.message).not.toContain("SECRET");
  });
  it("maxRetries=0 なら1回で諦める", async () => {
    const fetchFn = vi.fn(async () => res(500));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0, maxRetries: 0 });
    await expect(c.get("https://x/")).rejects.toMatchObject({ status: 500 });
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
  it("バックオフは base * 2^(n-1)", async () => {
    const waits: number[] = [];
    const c = createHttpClient({
      fetch: async () => res(500),
      sleep: async (ms) => void waits.push(ms),
      minIntervalMs: 0,
      backoffBaseMs: 100,
      maxRetries: 3,
    });
    await c.get("https://x/").catch(() => {});
    expect(waits.filter((w) => w > 0)).toEqual([100, 200, 400]);
  });
  it("429 のあと成功すれば返す", async () => {
    const seq = [res(429), res(200)];
    const c = createHttpClient({ fetch: async () => seq.shift()!, sleep: async () => {}, minIntervalMs: 0 });
    expect((await c.get("https://x/")).status).toBe(200);
  });
  it("fetch 未指定ならグローバル fetch を User-Agent 付きで使い、既定の sleep（setTimeout）で待つ", async () => {
    vi.useFakeTimers();
    const g = vi.fn(async (_u: string, _i?: RequestInit) => res(200));
    vi.stubGlobal("fetch", g);
    const c = createHttpClient({ minIntervalMs: 50 });
    await c.get("https://x/");
    const p = c.get("https://x/");
    await vi.advanceTimersByTimeAsync(50);
    expect((await p).status).toBe(200);
    expect(g).toHaveBeenCalledTimes(2);
    expect(((g.mock.calls[0]![1] as RequestInit).headers as Record<string, string>)["User-Agent"]).toMatch(/recruit-check-batch/);
  });
  it("userAgent を差し替えられ、呼び出し側ヘッダが優先される", async () => {
    const fetchFn = vi.fn(async (_u: string, _i?: RequestInit) => res(200));
    const c = createHttpClient({ fetch: fetchFn, sleep: async () => {}, minIntervalMs: 0, userAgent: "UA1" });
    await c.get("https://x/", { "User-Agent": "UA2" });
    expect((fetchFn.mock.calls[0]![1]!.headers as Record<string, string>)["User-Agent"]).toBe("UA2");
  });
});
