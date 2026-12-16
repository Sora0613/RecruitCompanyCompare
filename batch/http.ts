// 公的APIへの負荷に配慮した HTTP クライアント（待機・指数バックオフのリトライ）。
// fetch / sleep を注入できるのでテストではネットワークを使わない。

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
  /** 各リクエストの前に入れる待機（ms） */
  delayMs?: number;
  /** リトライ回数の上限（最初の1回は含まない） */
  maxRetries?: number;
  /** バックオフの初期値（ms） */
  backoffBaseMs?: number;
  userAgent?: string;
}

export interface HttpClient {
  get(url: string, headers?: Record<string, string>): Promise<Response>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function createHttpClient(opts: HttpClientOptions = {}): HttpClient {
  const fetchFn: FetchFn = opts.fetch ?? ((url, init) => fetch(url, init));
  const sleep = opts.sleep ?? defaultSleep;
  const delayMs = opts.delayMs ?? 300;
  const maxRetries = opts.maxRetries ?? 3;
  const base = opts.backoffBaseMs ?? 1000;
  // 個人情報を含めない固定の識別子
  const userAgent = opts.userAgent ?? "recruit-check-batch/0.1 (public data aggregator)";

  return {
    async get(url, headers = {}) {
      let lastError: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        if (attempt > 0) await sleep(base * 2 ** (attempt - 1));
        await sleep(delayMs);
        try {
          const res = await fetchFn(url, { headers: { "User-Agent": userAgent, ...headers } });
          if (res.ok) return res;
          if (res.status === 429 || res.status >= 500) {
            lastError = new HttpError(res.status, url);
            continue;
          }
          throw new HttpError(res.status, url);
        } catch (e) {
          if (e instanceof HttpError && e.status !== 429 && e.status < 500) throw e;
          lastError = e instanceof HttpError ? e : new Error(`network error: ${redactUrl(url)}: ${(e as Error).message}`);
        }
      }
      throw lastError;
    },
  };
}
