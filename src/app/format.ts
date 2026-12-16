import type { SourceInfo } from "../core/types";
const JST = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "numeric",
  day: "numeric",
});

/** 日付を [年, 月, 日] にする。YYYY-MM-DD はそのまま、ISO日時は JST の日付。解釈できなければ null */
function parts(s: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  const get = (type: string) => Number(JST.formatToParts(d).find((p) => p.type === type)?.value);
  return [get("year"), get("month"), get("day")];
}

export function formatDate(s: string): string {
  const p = parts(s);
  return p ? `${p[0]}年${p[1]}月${p[2]}日` : s;
}

export function formatMonth(s: string): string {
  const p = parts(s);
  return p ? `${p[0]}年${p[1]}月` : s;
}

/** 業種内の上位%を表示用の文にする。50%を超える場合は「中央値以下」とする */
export function formatIndustryRank(topPercent: number): string {
  const p = Math.round(topPercent);
  return p <= 50 ? `同じ業種の中で上位 ${p}%` : "同じ業種の中央値以下";
}

/** EDINET の出典表示。有価証券届出書は決算期ではなく提出日で示す */
export function formatEdinetSource(edinet: NonNullable<SourceInfo["edinet"]>): string {
  return edinet.docType === "registrationStatement"
    ? `有価証券届出書（${formatDate(edinet.periodEnd)}提出）`
    : `有価証券報告書（${formatMonth(edinet.periodEnd)}期）`;
}
