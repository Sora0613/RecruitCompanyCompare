// 公的APIへの負荷に配慮した HTTP クライアント（待機・指数バックオフのリトライ）。
// fetch / sleep を注入できるのでテストではネットワークを使わない。

import { errorMessage } from "./errors";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly url: string,
    message?: string,
  ) {
    super(message ?? `HTTP ${status}: ${redactUrl(url)}`);
    this.name = "HttpError";
  }
}

/** ログ・エラーに API キーが出ないよう、クエリの Subscription-Key を伏せる */
export function redactUrl(url: string): string {
  return url.replace(/(Subscription-Key=)[^&]*/i, "$1***");
}

export interface HttpClientOptions {
  fetch?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  /** 現在時刻（ms）。テスト用 */
  now?: () => number;
  /** 同一ホストへのリクエスト間に空ける最小間隔（ms） */
  minIntervalMs?: number;
  /** リトライ回数の上限（最初の1回は含まない） */
  maxRetries?: number;
  /** バックオフの初期値（ms） */
  backoffBaseMs?: number;
  /** 1リクエストのタイムアウト（ms） */
  timeoutMs?: number;
  userAgent?: string;
}

export interface HttpClient {
  get(url: string, headers?: Record<string, string>): Promise<Response>;
}

/** 1リクエストのタイムアウト既定値 */
export const DEFAULT_TIMEOUT_MS = 60_000;
/** 追従するリダイレクトの最大回数 */
const MAX_REDIRECTS = 5;

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createHttpClient(opts: HttpClientOptions = {}): HttpClient {
  const fetchFn: FetchFn = opts.fetch ?? ((url, init) => fetch(url, init));
  const sleep = opts.sleep ?? defaultSleep;
  const now = opts.now ?? Date.now;
  const minInterval = opts.minIntervalMs ?? 300;
  const maxRetries = opts.maxRetries ?? 3;
  const base = opts.backoffBaseMs ?? 1000;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  // 個人情報を含めない固定の識別子
  const userAgent = opts.userAgent ?? "recruit-check-batch/0.1 (public data aggregator)";

  /** ホストごとの「次に送ってよい時刻」。同期的に予約するので並行呼び出しでも間隔が守られる */
  const nextSlot = new Map<string, number>();
  async function waitTurn(url: string): Promise<void> {
    if (minInterval <= 0) return;
    const host = new URL(url).host;
    const t = now();
    const slot = Math.max(t, nextSlot.get(host) ?? 0);
    nextSlot.set(host, slot + minInterval);
    if (slot > t) await sleep(slot - t);
  }

  /** 1回分の取得。リダイレクトは同一ホストのみ手動で追従（API キーがクエリに載るため） */
  async function fetchOnce(url: string, headers: Record<string, string>): Promise<Response> {
    let current = url;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      await waitTurn(current);
      const res = await fetchFn(current, {
        headers: { "User-Agent": userAgent, ...headers },
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status < 300 || res.status >= 400) return res;
      const loc = res.headers.get("location");
      if (!loc) return res;
      const next = new URL(loc, current);
      if (next.host !== new URL(url).host || next.protocol !== new URL(url).protocol) {
        throw new HttpError(res.status, url, `HTTP ${res.status}: 別ホストへのリダイレクトは追従しません: ${redactUrl(url)}`);
      }
      current = next.toString();
    }
    throw new HttpError(310, url, `リダイレクトが多すぎます: ${redactUrl(url)}`);
  }

  return {
    async get(url, headers = {}) {
      let lastError: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (attempt > 0) await sleep(base * 2 ** (attempt - 1));
        try {
          const res = await fetchOnce(url, headers);
          if (res.ok) return res;
          if (res.status === 429 || res.status >= 500) {
            lastError = new HttpError(res.status, url);
            continue;
          }
          throw new HttpError(res.status, url);
        } catch (e) {
          if (e instanceof HttpError && e.status !== 429 && e.status < 500) throw e;
          lastError = e instanceof HttpError ? e : new Error(`network error: ${redactUrl(url)}: ${errorMessage(e)}`);
        }
      }
      throw lastError;
    },
  };
}
