import { describe, expect, it, vi } from "vitest";
import { HttpError, type HttpClient } from "../http";
import type { PdfItem } from "./parse";

const mockPages = vi.hoisted(() => ({ value: [] as PdfItem[][], destroyed: false, textless: false }));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({
  getDocument: () => ({
    promise: Promise.resolve({
      loadingTask: {
        destroy: async () => {
          mockPages.destroyed = true;
        },
      },
      numPages: mockPages.value.length,
      getPage: async (n: number) => ({
        getTextContent: async () => ({
          items: [
            ...mockPages.value[n - 1]!.map((i) => ({ str: i.str, transform: [1, 0, 0, 1, i.x, i.y] })),
            { str: "   ", transform: [1, 0, 0, 1, 0, 0] }, // 空白のみは捨てられる
            { type: "beginMarkedContent" }, // str を持たない要素は捨てられる
          ],
        }),
      }),
    }),
  }),
}));

import { extractPdfPages, fetchMhlwData, findLatestPdfUrl, MHLW_LIST_PAGE } from "./fetchPdf";

// 厚労省「長時間労働削減に向けた取組」ページ（https://www.mhlw.go.jp/kinkyu/151106.html）の該当部分
const html = `
<li><a data-icon="pdf" href="https://www.mhlw.go.jp/kinkyu/dl/151106-02.pdf" target="_blank">労使団体への要請［549KB］</a></li>
<li><a data-icon="pdf" target="_blank" data-icon="pdf" href="/content/001725374.pdf">労働基準関係法令違反に係る公表事案 ［363KB］</a>&#160;<script>dateCH("2026","11","30");</script></li>
<li><a data-icon="pdf" href="https://www.mhlw.go.jp/kinkyu/dl/170510-02.pdf" target="_blank">参考：公表事案のホームページ掲載の基準［112KB］</a></li>`;

describe("findLatestPdfUrl", () => {
  it("リンク文言から公表事案PDFを探し、相対パスを絶対URLにする", () => {
    expect(findLatestPdfUrl(html, "https://www.mhlw.go.jp/kinkyu/151106.html")).toBe("https://www.mhlw.go.jp/content/001725374.pdf");
  });
  it("「参考：…基準」など別のPDFは選ばない", () => {
    const only = `<a href="/x/ref.pdf">参考：公表事案のホームページ掲載の基準</a>`;
    expect(findLatestPdfUrl(only, "https://www.mhlw.go.jp/")).toBeNull();
  });
  it("見つからなければ null", () => {
    expect(findLatestPdfUrl("<html></html>", "https://www.mhlw.go.jp/")).toBeNull();
  });
});

describe("findLatestPdfUrl（リンク先の検証）", () => {
  const link = (href: string) => `<a href="${href}">労働基準関係法令違反に係る公表事案</a>`;
  it("https かつ mhlw.go.jp ホストのみ許可する", () => {
    expect(findLatestPdfUrl(link("http://www.mhlw.go.jp/a.pdf"), "https://www.mhlw.go.jp/")).toBeNull();
    expect(findLatestPdfUrl(link("https://evil.example.com/a.pdf"), "https://www.mhlw.go.jp/")).toBeNull();
    expect(findLatestPdfUrl(link("https://mhlw.go.jp.evil.com/a.pdf"), "https://www.mhlw.go.jp/")).toBeNull();
    expect(findLatestPdfUrl(link("https://www.mhlw.go.jp/a.pdf"), "https://www.mhlw.go.jp/")).toBe("https://www.mhlw.go.jp/a.pdf");
    expect(findLatestPdfUrl(link("https://mhlw.go.jp/a.pdf"), "https://www.mhlw.go.jp/")).toBe("https://mhlw.go.jp/a.pdf");
  });
  it("不許可のリンクは飛ばして次の許可リンクを返す", () => {
    const h = link("https://evil.example.com/a.pdf") + link("/ok.pdf");
    expect(findLatestPdfUrl(h, "https://www.mhlw.go.jp/")).toBe("https://www.mhlw.go.jp/ok.pdf");
  });
});

describe("findLatestPdfUrl（追加）", () => {
  it("href が絶対URLならそのまま返す", () => {
    const h = `<a href="https://www.mhlw.go.jp/x/a.pdf">労働基準関係法令違反に係る公表事案 [1MB]</a>`;
    expect(findLatestPdfUrl(h, "https://www.mhlw.go.jp/")).toBe("https://www.mhlw.go.jp/x/a.pdf");
  });
  it("リンク文言内のタグは無視して判定する", () => {
    const h = `<a href="/a.pdf"><span>労働基準関係法令違反に係る公表事案</span></a>`;
    expect(findLatestPdfUrl(h, "https://www.mhlw.go.jp/")).toBe("https://www.mhlw.go.jp/a.pdf");
  });
  it("PDF でないリンク（.html）は選ばない", () => {
    const h = `<a href="/a.html">労働基準関係法令違反に係る公表事案</a>`;
    expect(findLatestPdfUrl(h, "https://www.mhlw.go.jp/")).toBeNull();
  });
  it("クエリ付き .pdf?x=1 も PDF とみなす", () => {
    const h = `<a href="/a.pdf?v=2">労働基準関係法令違反に係る公表事案</a>`;
    expect(findLatestPdfUrl(h, "https://www.mhlw.go.jp/")).toBe("https://www.mhlw.go.jp/a.pdf?v=2");
  });
  it("href のない a は読み飛ばし、複数あれば最初の該当を返す", () => {
    const h = `<a name="x">労働基準関係法令違反に係る公表事案</a><a href="/1.pdf">労働基準関係法令違反に係る公表事案</a><a href="/2.pdf">労働基準関係法令違反に係る公表事案</a>`;
    expect(findLatestPdfUrl(h, "https://www.mhlw.go.jp/")).toBe("https://www.mhlw.go.jp/1.pdf");
  });
  it("空文字の HTML は null", () => {
    expect(findLatestPdfUrl("", "https://www.mhlw.go.jp/")).toBeNull();
  });
});

describe("extractPdfPages", () => {
  it("ページごとに位置付きテキストを返し、空白のみ・str なしを除いて後始末する", async () => {
    mockPages.value = [[{ x: 1, y: 2, str: "表紙" }], [{ x: 3, y: 4, str: "本文" }]];
    mockPages.destroyed = false;
    const r = await extractPdfPages(new Uint8Array([1]));
    expect(r).toEqual([[{ x: 1, y: 2, str: "表紙" }], [{ x: 3, y: 4, str: "本文" }]]);
    expect(mockPages.destroyed).toBe(true);
  });
  it("0ページなら空配列", async () => {
    mockPages.value = [];
    expect(await extractPdfPages(new Uint8Array())).toEqual([]);
  });
});

describe("fetchMhlwData", () => {
  const listHtml = `<a href="/content/1.pdf">労働基準関係法令違反に係る公表事案 [1MB]</a>`;
  function fakeHttp(handler: (url: string) => Response | Promise<Response>): HttpClient & { urls: string[] } {
    const urls: string[] = [];
    return {
      urls,
      async get(url) {
        urls.push(url);
        return handler(url);
      },
    };
  }
  const coverAndCase: PdfItem[][] = [
    [{ x: 10, y: 10, str: "掲載日：令和８年11月30日" }],
    [
      { x: 40, y: 500, str: "東京労働局" },
      { x: 68, y: 490, str: "企業・事業場名称" },
      { x: 40, y: 462, str: "テスト工業（株）" },
      { x: 181, y: 462, str: "東京都千代田区" },
      { x: 280, y: 462, str: "R8.3.12" },
      { x: 325, y: 462, str: "労働基準法第32条" },
      { x: 494, y: 462, str: "違法な時間外労働" },
    ],
  ];

  it("一覧ページ→PDF→解析の順に取得し、掲載日と事案を返す（onPdf にバイト列を渡す）", async () => {
    mockPages.value = coverAndCase;
    const http = fakeHttp((url) => (url === MHLW_LIST_PAGE ? new Response(listHtml) : new Response(new Uint8Array([1, 2, 3]))));
    const onPdf = vi.fn();
    const r = await fetchMhlwData(http, onPdf);
    expect(http.urls).toEqual([MHLW_LIST_PAGE, "https://www.mhlw.go.jp/content/1.pdf"]);
    expect(r.pdfUrl).toBe("https://www.mhlw.go.jp/content/1.pdf");
    expect(r.asOf).toBe("2026-11-30");
    expect(r.cases).toHaveLength(1);
    expect(r.cases[0]).toMatchObject({ bureau: "東京労働局", name: "テスト工業（株）", publishedDate: "2026-03-12" });
    expect(onPdf).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]));
  });
  it("PDF が上限サイズを超えたら（Content-Length／実バイト数）例外で onPdf は呼ばれない", async () => {
    mockPages.value = coverAndCase;
    const onPdf = vi.fn();
    const big = fakeHttp((url) => (url === MHLW_LIST_PAGE ? new Response(listHtml) : new Response(new Uint8Array(3), { headers: { "content-length": "999" } })));
    await expect(fetchMhlwData(big, onPdf, { maxPdfBytes: 10 })).rejects.toThrow(/上限/);
    const real = fakeHttp((url) => (url === MHLW_LIST_PAGE ? new Response(listHtml) : new Response(new Uint8Array(11))));
    await expect(fetchMhlwData(real, onPdf, { maxPdfBytes: 10 })).rejects.toThrow(/上限/);
    expect(onPdf).not.toHaveBeenCalled();
  });
  it("onPdf は省略できる", async () => {
    mockPages.value = coverAndCase;
    const http = fakeHttp((url) => (url === MHLW_LIST_PAGE ? new Response(listHtml) : new Response(new Uint8Array([1]))));
    await expect(fetchMhlwData(http)).resolves.toMatchObject({ asOf: "2026-11-30" });
  });
  it("掲載日が表紙から取れなければ asOf は null（事案は返す）", async () => {
    mockPages.value = [[{ x: 1, y: 1, str: "表紙" }], coverAndCase[1]!];
    const http = fakeHttp((url) => (url === MHLW_LIST_PAGE ? new Response(listHtml) : new Response(new Uint8Array([1]))));
    const r = await fetchMhlwData(http);
    expect(r.asOf).toBeNull();
    expect(r.cases).toHaveLength(1);
  });
  it("PDF が0ページでも asOf=null・事案0件で落ちない", async () => {
    mockPages.value = [];
    const http = fakeHttp((url) => (url === MHLW_LIST_PAGE ? new Response(listHtml) : new Response(new Uint8Array([1]))));
    expect(await fetchMhlwData(http)).toMatchObject({ asOf: null, cases: [] });
  });
  it("リンクが見つからなければ PDF を取りに行かず例外", async () => {
    const http = fakeHttp(() => new Response("<html></html>"));
    await expect(fetchMhlwData(http)).rejects.toThrow(/リンクが見つかりません/);
    expect(http.urls).toEqual([MHLW_LIST_PAGE]);
  });
  it("一覧ページの HTTP エラーはそのまま伝わる", async () => {
    const http = fakeHttp(() => {
      throw new HttpError(503, MHLW_LIST_PAGE);
    });
    await expect(fetchMhlwData(http)).rejects.toMatchObject({ status: 503 });
  });
  it("PDF ダウンロードの HTTP エラーはそのまま伝わり onPdf は呼ばれない", async () => {
    const http = fakeHttp((url) => {
      if (url === MHLW_LIST_PAGE) return new Response(listHtml);
      throw new HttpError(404, url);
    });
    const onPdf = vi.fn();
    await expect(fetchMhlwData(http, onPdf)).rejects.toMatchObject({ status: 404 });
    expect(onPdf).not.toHaveBeenCalled();
  });
});
