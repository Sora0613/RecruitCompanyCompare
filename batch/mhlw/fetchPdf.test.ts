import { describe, expect, it } from "vitest";
import { findLatestPdfUrl } from "./fetchPdf";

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
