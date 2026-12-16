// EDINET コードリスト（https://disclosure2dl.edinet-fsa.go.jp/searchdocument/codelist/Edinetcode.zip）
// 形式（実ファイルで確認）：ZIP 内の EdinetcodeDlInfo.csv、Shift_JIS、カンマ区切り、
// 1行目＝ダウンロード実行日などのメタ情報、2行目＝見出し、3行目以降＝データ。
import { unzipSync } from "fflate";
import { parseDelimited } from "../csv";
import { createHttpClient, type HttpClient } from "../http";
import { extractPrefecture } from "../normalize";

export const CODELIST_URL = "https://disclosure2dl.edinet-fsa.go.jp/searchdocument/codelist/Edinetcode.zip";

export interface CodeListEntry {
  edinetCode: string;
  secCode: string | null;
  corporateNumber: string | null;
  name: string;
  nameKana: string | null;
  industry: string;
  /** コードリストの所在地（都道府県を含まないことが多い） */
  address: string;
  prefecture: string | null;
}

/** 5桁の証券コード（末尾は0）→ 4桁 */
export function toSecCode4(code5: string): string | null {
  const c = code5.trim();
  if (c.length !== 5) return null;
  return c.slice(0, 4);
}

export function decodeCodeListCsv(bytes: Uint8Array): string {
  return new TextDecoder("shift_jis").decode(bytes);
}

const REQUIRED = [
  "ＥＤＩＮＥＴコード",
  "提出者種別",
  "上場区分",
  "提出者名",
  "提出者名（ヨミ）",
  "所在地",
  "提出者業種",
  "証券コード",
  "提出者法人番号",
] as const;

export function parseCodeList(text: string): CodeListEntry[] {
  const rows = parseDelimited(text, ",");
  // 先頭はメタ情報行。見出し行（ＥＤＩＮＥＴコードを含む行）を探す
  const headerIdx = rows.findIndex((r) => r.includes("ＥＤＩＮＥＴコード"));
  if (headerIdx < 0) throw new Error("EDINETコードリストの見出し行が見つかりません");
  const header = rows[headerIdx]!;
  const col: Record<string, number> = {};
  for (const name of REQUIRED) {
    const i = header.indexOf(name);
    if (i < 0) throw new Error(`EDINETコードリストに列「${name}」がありません`);
    col[name] = i;
  }
  const get = (r: string[], name: (typeof REQUIRED)[number]) => (r[col[name]!] ?? "").trim();

  const out: CodeListEntry[] = [];
  for (const r of rows.slice(headerIdx + 1)) {
    if (get(r, "上場区分") !== "上場") continue;
    // 外国法人は国内の勤務先として扱えないため除く
    if (get(r, "提出者種別") !== "内国法人・組合") continue;
    const kana = get(r, "提出者名（ヨミ）")
      .replace(/カブシキガイシャ|ユウゲンガイシャ/g, "")
      .replace(/[\s　]+/g, "");
    const address = get(r, "所在地");
    out.push({
      edinetCode: get(r, "ＥＤＩＮＥＴコード"),
      secCode: toSecCode4(get(r, "証券コード")),
      corporateNumber: get(r, "提出者法人番号") || null,
      name: get(r, "提出者名"),
      nameKana: kana || null,
      industry: get(r, "提出者業種"),
      address,
      prefecture: extractPrefecture(address),
    });
  }
  return out;
}

export async function fetchCodeList(http: HttpClient = createHttpClient()): Promise<CodeListEntry[]> {
  const res = await http.get(CODELIST_URL);
  const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
  const name = Object.keys(zip).find((n) => n.toLowerCase().endsWith(".csv"));
  if (!name) throw new Error("EDINETコードリストZIPにCSVがありません");
  return parseCodeList(decodeCodeListCsv(zip[name]!));
}
