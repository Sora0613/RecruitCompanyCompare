// 厚労省「労働基準関係法令違反に係る公表事案」の最新PDFの取得とテキスト位置情報の抽出。
// 一覧ページ https://www.mhlw.go.jp/kinkyu/151106.html に最新版PDFへのリンクがある（実ページで確認）。
import type { HttpClient } from "../http";
import { parseMhlwPages, type MhlwCase, type PdfPage } from "./parse";

export const MHLW_LIST_PAGE = "https://www.mhlw.go.jp/kinkyu/151106.html";
const LINK_TEXT = "労働基準関係法令違反に係る公表事案";
/** PDF のサイズ上限（100MB） */
export const MAX_PDF_BYTES = 100 * 1024 * 1024;

/** https かつ mhlw.go.jp（またはそのサブドメイン）のみ許可 */
function isAllowedPdfUrl(u: URL): boolean {
  return u.protocol === "https:" && (u.hostname === "mhlw.go.jp" || u.hostname.endsWith(".mhlw.go.jp"));
}

export function findLatestPdfUrl(html: string, baseUrl: string): string | null {
  for (const m of html.matchAll(/<a\s([^>]*)>([\s\S]*?)<\/a>/g)) {
    const attrs = m[1]!;
    const text = m[2]!.replace(/<[^>]*>/g, "").trim();
    const href = /href="([^"]+)"/.exec(attrs)?.[1];
    // 「参考：公表事案のホームページ掲載の基準」等を除くため、リンク文言が本題で始まるものに限る
    if (href && /\.pdf(\?|$)/i.test(href) && text.startsWith(LINK_TEXT)) {
      let url: URL;
      try {
        url = new URL(href, baseUrl);
      } catch {
        continue;
      }
      if (isAllowedPdfUrl(url)) return url.toString();
    }
  }
  return null;
}

/** pdfjs-dist でPDFの各ページのテキスト（位置付き）を取り出す */
export async function extractPdfPages(data: Uint8Array): Promise<PdfPage[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data, useSystemFonts: true, verbosity: 0 }).promise;
  const pages: PdfPage[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const items: PdfPage = [];
    for (const it of content.items) {
      if (!("str" in it) || it.str.trim() === "") continue;
      items.push({ x: it.transform[4]!, y: it.transform[5]!, str: it.str });
    }
    pages.push(items);
  }
  await doc.loadingTask.destroy();
  return pages;
}

export interface MhlwData {
  asOf: string | null;
  cases: MhlwCase[];
  pdfUrl: string;
}

export async function fetchMhlwData(http: HttpClient, onPdf?: (bytes: Uint8Array) => void, opts: { maxPdfBytes?: number } = {}): Promise<MhlwData> {
  const maxPdfBytes = opts.maxPdfBytes ?? MAX_PDF_BYTES;
  const html = await (await http.get(MHLW_LIST_PAGE)).text();
  const pdfUrl = findLatestPdfUrl(html, MHLW_LIST_PAGE);
  if (!pdfUrl) throw new Error("厚労省の一覧ページから公表事案PDFのリンクが見つかりません");
  const res = await http.get(pdfUrl);
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > maxPdfBytes) throw new Error(`公表事案PDFが上限サイズ（${maxPdfBytes} バイト）を超えています（Content-Length ${declared}）`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > maxPdfBytes) throw new Error(`公表事案PDFが上限サイズ（${maxPdfBytes} バイト）を超えています（${bytes.length} バイト）`);
  onPdf?.(bytes);
  const { asOf, cases } = parseMhlwPages(await extractPdfPages(bytes));
  return { asOf, cases, pdfUrl };
}
