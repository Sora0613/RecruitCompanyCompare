// 厚労省「労働基準関係法令違反に係る公表事案」PDF のテキスト位置情報（pdfjs の items）から事案を分解する。
//
// 実PDF（https://www.mhlw.go.jp/content/001725374.pdf, 掲載日 令和8年11月30日, A4横）で確認した構造:
//  - 1ページ目は表紙（「掲載日：令和８年11月30日」を含む）
//  - 以降、ページ上部に「○○労働局」、その下に見出し行
//    「企業・事業場名称 / 所在地 / 公表日 / 違反法条 / 事案概要 / その他参考事項」
//  - 各事案は6列の表で、セルは縦中央揃え。公表日セル（例 R7.12.17）の y が行の中心になる。
//  - 長い文は複数の items（行）に分かれて出力される。

export interface PdfItem {
  x: number;
  y: number;
  str: string;
}
export type PdfPage = PdfItem[];

export interface MhlwCase {
  bureau: string;
  name: string;
  location: string;
  /** YYYY-MM-DD */
  publishedDate: string;
  law: string;
  summary: string;
}

const ERA_BASE: Record<string, number> = { R: 2018, H: 1988, S: 1925, T: 1911 };
const KANJI_ERA: Record<string, number> = { 令和: 2018, 平成: 1988, 昭和: 1925, 大正: 1911 };

function ymd(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1) return null;
  // 月ごとの日数で検証する（2/30 や 4/31 のような実在しない日付を弾く）
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > daysInMonth) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "R7.12.17" や "令和８年11月30日" → "YYYY-MM-DD" */
export function parseJapaneseDate(text: string): string | null {
  const s = text.normalize("NFKC").trim();
  let m = /^([RHST])(\d+)\.(\d+)\.(\d+)/.exec(s);
  if (m) return ymd(ERA_BASE[m[1]!]! + Number(m[2]), Number(m[3]), Number(m[4]));
  m = /(令和|平成|昭和|大正)(元|\d+)年(\d+)月(\d+)日/.exec(s);
  if (m) return ymd(KANJI_ERA[m[1]!]! + (m[2] === "元" ? 1 : Number(m[2])), Number(m[3]), Number(m[4]));
  return null;
}

export function parseAsOfDate(coverPage: PdfPage): string | null {
  for (const it of coverPage) {
    if (it.str.normalize("NFKC").includes("掲載日")) return parseJapaneseDate(it.str);
  }
  return null;
}

// 列の境界（x, pt）。実PDFの各列の左端: 名称 40 / 所在地 181 / 公表日 約275-280（中央揃え）/ 違反法条 326 / 事案概要 494 / その他 691
const COL_BOUNDS = [175, 268, 322, 490, 688] as const;
type Col = 0 | 1 | 2 | 3 | 4 | 5; // 名称, 所在地, 公表日, 違反法条, 事案概要, その他
function columnOf(x: number): Col {
  let c = 0;
  for (const b of COL_BOUNDS) if (x >= b) c++;
  return c as Col;
}

const DATE_CELL = /^[RHST]\d+\.\d+\.\d+$/;
const HEADER_LABEL = "企業・事業場名称";

function joinLines(items: PdfItem[], sep: string): string {
  return items
    .slice()
    .sort((a, b) => b.y - a.y || a.x - b.x)
    .map((i) => i.str.trim())
    .filter(Boolean)
    .join(sep);
}

/** 表紙(先頭ページ)以外のページから事案を取り出す */
export function parseMhlwPages(pages: PdfPage[]): { asOf: string | null; cases: MhlwCase[] } {
  const asOf = pages[0] ? parseAsOfDate(pages[0]) : null;
  const cases: MhlwCase[] = [];
  let bureau = "";

  for (const page of pages.slice(1)) {
    const header = page.find((i) => i.str.trim() === HEADER_LABEL);
    if (!header) continue; // 見出しのないページ（想定外）は読み飛ばす
    const top = header.y;
    const b = page.find((i) => /労働局$/.test(i.str.trim()) && i.x < 80 && i.y > top);
    if (b) bureau = b.str.trim();

    // 「R8.3.12送検」はその他参考事項の記載。列境界付近に出たり、概要と同じ items に続けて出ることがあるので除く
    const body = page
      .map((i) => ({ ...i, str: i.str.replace(/\s*[RHST]\d+\.\d+\.\d+\s*送検.*$/, "") }))
      .filter((i) => i.y < top - 1 && i.str.trim() !== "");
    const anchors = body.filter((i) => columnOf(i.x) === 2 && DATE_CELL.test(i.str.trim()));
    if (anchors.length === 0) continue;

    const groups = anchors.map(() => [] as PdfItem[]);
    for (const it of body) {
      let best = 0;
      for (let k = 1; k < anchors.length; k++) {
        if (Math.abs(anchors[k]!.y - it.y) < Math.abs(anchors[best]!.y - it.y)) best = k;
      }
      groups[best]!.push(it);
    }

    anchors.forEach((anchor, k) => {
      const col = (c: Col) => groups[k]!.filter((i) => columnOf(i.x) === c);
      const date = parseJapaneseDate(anchor.str);
      if (!date) return;
      cases.push({
        bureau,
        name: joinLines(col(0), ""),
        location: joinLines(col(1), ""),
        publishedDate: date,
        law: joinLines(col(3), "、"),
        summary: joinLines(col(4), ""),
      });
    });
  }
  return { asOf, cases };
}
