// 安全装置：壊れたデータで配信中の companies.json を上書きしないための判定（純粋関数）。
import type { Dataset } from "../src/core/types";

/** 会社数が前回のこの割合未満に減ったら NG */
export const MIN_COMPANY_RATIO = 0.8;
/** 有報から値を取れた会社が全体のこの割合未満なら NG */
export const MIN_COVERAGE_RATIO = 0.5;
/** 有報の値がある会社数・残業時間がある会社数・公表事案の総数が前回のこの割合未満に急減したら NG */
export const MIN_PREVIOUS_RATIO = 0.7;

export interface GuardResult {
  ok: boolean;
  reason?: string;
}

export interface DatasetSummary {
  companies: number;
  /** 有報（EDINET）の値がある会社数 */
  withEdinet: number;
  /** 月平均残業時間が null でない会社数 */
  withOvertime: number;
  /** 公表事案の総数 */
  violations: number;
}

export function summarizeDataset(d: Pick<Dataset, "companies">): DatasetSummary {
  let withEdinet = 0;
  let withOvertime = 0;
  let violations = 0;
  for (const c of d.companies) {
    if (c.sources.edinet) withEdinet++;
    if (c.overtimeHoursPerMonth !== null) withOvertime++;
    violations += c.violations.length;
  }
  return { companies: d.companies.length, withEdinet, withOvertime, violations };
}

/** 新しい会社数が前回の80%未満（または0社）なら NG */
export function checkCompanyCount(previous: number | null, next: number): GuardResult {
  if (next <= 0) return { ok: false, reason: "会社数が0です" };
  if (previous !== null && next < previous * MIN_COMPANY_RATIO) {
    return { ok: false, reason: `会社数が前回 ${previous} 社から ${next} 社に減っています（${MIN_COMPANY_RATIO * 100}%未満）` };
  }
  return { ok: true };
}

/** 有報から値を取れた会社が全体の半分未満なら NG */
export function checkCoverage(total: number, withEdinet: number): GuardResult {
  if (total > 0 && withEdinet < total * MIN_COVERAGE_RATIO) {
    return { ok: false, reason: `有価証券報告書から値を取れた会社が ${withEdinet}/${total} 社しかありません（${MIN_COVERAGE_RATIO * 100}%未満）` };
  }
  return { ok: true };
}

/** 前回データとの比較。前回がなければ（初回）会社数とカバレッジだけを見る */
export function checkAgainstPrevious(previous: DatasetSummary | null, next: DatasetSummary): GuardResult {
  const checks: GuardResult[] = [checkCompanyCount(previous?.companies ?? null, next.companies), checkCoverage(next.companies, next.withEdinet)];
  if (previous) {
    const drop = (label: string, prev: number, now: number): GuardResult =>
      now < prev * MIN_PREVIOUS_RATIO
        ? { ok: false, reason: `${label}が前回 ${prev} から ${now} に急減しています（${MIN_PREVIOUS_RATIO * 100}%未満）` }
        : { ok: true };
    checks.push(
      drop("有価証券報告書の値がある会社数", previous.withEdinet, next.withEdinet),
      drop("残業時間がある会社数", previous.withOvertime, next.withOvertime),
      drop("公表事案の総数", previous.violations, next.violations),
    );
  }
  return checks.find((c) => !c.ok) ?? { ok: true };
}
