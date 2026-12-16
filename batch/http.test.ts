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
