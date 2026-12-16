// 安全装置：壊れたデータで配信中の companies.json を上書きしないための判定（純粋関数）。

export interface GuardResult {
  ok: boolean;
  reason?: string;
}

/** 新しい会社数が前回の80%未満（または0社）なら NG */
export function checkCompanyCount(previous: number | null, next: number): GuardResult {
  if (next <= 0) return { ok: false, reason: "会社数が0です" };
  if (previous !== null && next < previous * 0.8) {
    return { ok: false, reason: `会社数が前回 ${previous} 社から ${next} 社に減っています（80%未満）` };
  }
  return { ok: true };
}

/** 有報から値を取れた会社が全体の半分未満なら NG */
export function checkCoverage(total: number, withEdinet: number): GuardResult {
  if (total > 0 && withEdinet < total * 0.5) {
    return { ok: false, reason: `有価証券報告書から値を取れた会社が ${withEdinet}/${total} 社しかありません（50%未満）` };
  }
  return { ok: true };
}
