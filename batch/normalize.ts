// batch 内で使う最小限の正規化（src/core の正規化とは独立）。

const PREFECTURES = [
  "北海道", "青森県", "岩手県", "宮城県", "秋田県", "山形県", "福島県",
  "茨城県", "栃木県", "群馬県", "埼玉県", "千葉県", "東京都", "神奈川県",
  "新潟県", "富山県", "石川県", "福井県", "山梨県", "長野県", "岐阜県",
  "静岡県", "愛知県", "三重県", "滋賀県", "京都府", "大阪府", "兵庫県",
  "奈良県", "和歌山県", "鳥取県", "島根県", "岡山県", "広島県", "山口県",
  "徳島県", "香川県", "愛媛県", "高知県", "福岡県", "佐賀県", "長崎県",
  "熊本県", "大分県", "宮崎県", "鹿児島県", "沖縄県",
] as const;

/** 社名の照合用正規化：NFKC → 法人格の除去 → 前後の空白除去（内部の空白は1つに畳む）。大文字小文字は区別する */
export function normalizeCompanyName(name: string): string {
  return name
    .normalize("NFKC")
    .replace(/株式会社|有限会社|合同会社|\(株\)|\(有\)|\(合\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractPrefecture(address: string): string | null {
  const a = address.normalize("NFKC").trim();
  return PREFECTURES.find((p) => a.startsWith(p)) ?? null;
}

/** 先頭の都道府県を除いた残り（なければそのまま）。NFKC 済みで返す */
export function stripPrefecture(address: string): string {
  const a = address.normalize("NFKC").trim();
  const p = extractPrefecture(a);
  return p ? a.slice(p.length) : a;
}
