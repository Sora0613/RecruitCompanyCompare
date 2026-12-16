/** "YYYY-MM-DD..." を [年, 月, 日] にする。解釈できなければ null */
function parts(s: string): [number, number, number] | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function formatDate(s: string): string {
  const p = parts(s);
  return p ? `${p[0]}年${p[1]}月${p[2]}日` : s;
}

export function formatMonth(s: string): string {
  const p = parts(s);
  return p ? `${p[0]}年${p[1]}月` : s;
}

/** 業種内の上位%を表示用の文にする。50%を超える場合は「下半分」とする */
export function formatIndustryRank(topPercent: number): string {
  const p = Math.round(topPercent);
  return p <= 50 ? `同じ業種の中で上位 ${p}%` : "同じ業種の中では下半分";
}
