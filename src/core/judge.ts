import {
  HIGH_TURNOVER_AGE,
  HIGH_TURNOVER_TENURE_YEARS,
  INDUSTRY_MIN_COMPANIES,
  LOSS_PERIODS_LIMIT,
  PERCENT_MAX,
  PERCENTILE_HIGHER_IS_BETTER,
  SCORE_CAUTION_PENALTY,
  SCORE_PER_PASSED,
  STABILITY_MIN_DATA_PERIODS,
  STABILITY_PERIODS,
  TOO_SMALL_EMPLOYEES,
  YEN_PER_MAN,
} from "./constants";
import { percentile } from "./percentile";
import type {
  AdjustableKey,
  Company,
  CriterionKey,
  CriterionResult,
  CriterionStatus,
  Judgment,
  RedFlag,
  Strictness,
  UserSettings,
  Verdict,
} from "./types";

type Metric = "salary" | "tenure" | "maleLeave";

const NO_DATA = "データなし";

const METRICS: readonly Metric[] = ["salary", "tenure", "maleLeave"];

const METRIC_VALUE: Record<Metric, (c: Company) => number | null> = {
  salary: (c) => c.averageAnnualSalaryYen,
  tenure: (c) => c.averageTenureYears,
  maleLeave: (c) => c.maleParentalLeaveRate,
};

/** 指標 → 厳しさ設定の項目 */
const METRIC_STRICTNESS_KEY: Record<Metric, AdjustableKey> = {
  salary: "salary",
  tenure: "workstyle",
  maleLeave: "workstyle",
};

type MetricRecord<T> = Record<Metric, T>;
type TopPercents = MetricRecord<number | null>;

/** 基準値・業種別分布を事前計算したもの */
export interface JudgeContext {
  /** 指標ごとの基準値。全社 null なら null */
  thresholds: MetricRecord<number | null>;
  /** 業種 → 指標 → 値のある会社の値（昇順ソート済み） */
  industryValues: Map<string, MetricRecord<number[]>>;
}

const emptyValues = (): MetricRecord<number[]> => ({
  salary: [],
  tenure: [],
  maleLeave: [],
});

export function createJudgeContext(companies: Company[], settings: UserSettings): JudgeContext {
  const industryValues = new Map<string, MetricRecord<number[]>>();
  const all = emptyValues();
  for (const c of companies) {
    let iv = industryValues.get(c.industry);
    if (!iv) {
      iv = emptyValues();
      industryValues.set(c.industry, iv);
    }
    for (const m of METRICS) {
      const v = METRIC_VALUE[m](c);
      if (v !== null) {
        all[m].push(v);
        iv[m].push(v);
      }
    }
  }
  for (const iv of industryValues.values()) {
    for (const m of METRICS) iv[m].sort((a, b) => a - b);
  }
  const threshold = (m: Metric): number | null => {
    const level: Strictness = settings.strictness[METRIC_STRICTNESS_KEY[m]];
    return percentile(all[m], PERCENTILE_HIGHER_IS_BETTER[level]);
  };
  return {
    thresholds: {
      salary: threshold("salary"),
      tenure: threshold("tenure"),
      maleLeave: threshold("maleLeave"),
    },
    industryValues,
  };
}

/** 昇順配列で v より大きい要素の数 */
function countGreater(sorted: readonly number[], v: number): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (sorted[mid]! <= v) lo = mid + 1;
    else hi = mid;
  }
  return sorted.length - lo;
}

/** 業種内で上位何%か（0〜100）= (より良い会社数+1)/n×100。比較できなければ null */
function topPercent(c: Company, m: Metric, ctx: JudgeContext): number | null {
  const v = METRIC_VALUE[m](c);
  if (v === null) return null;
  const values = ctx.industryValues.get(c.industry)?.[m];
  if (!values || values.length < INDUSTRY_MIN_COMPANIES) return null;
  const better = countGreater(values, v);
  return Math.min(PERCENT_MAX, ((better + 1) / values.length) * PERCENT_MAX);
}

function avg(xs: number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
}

const man = (yen: number): string => `${Math.round(yen / YEN_PER_MAN)}万円`;
const years = (y: number): string => `${y.toFixed(1)}年`;
const pct = (p: number): string => `${Math.round(p)}%`;

function statusOf(ok: boolean): CriterionStatus {
  return ok ? "pass" : "fail";
}

function roundOrNull(x: number | null): number | null {
  return x === null ? null : Math.round(x);
}

/** 「高いほど良い数値項目」（給与・定着）の判定 */
function higherIsBetterResult(
  key: CriterionKey,
  metric: Metric,
  label: string,
  format: (x: number) => string,
  c: Company,
  ctx: JudgeContext,
  tops: TopPercents,
): CriterionResult {
  const v = METRIC_VALUE[metric](c);
  const th = ctx.thresholds[metric];
  return {
    key,
    status: v === null || th === null ? "nodata" : statusOf(v >= th),
    valueText: v === null ? NO_DATA : `${label} ${format(v)}`,
    thresholdText: th === null ? `基準 ${NO_DATA}` : `基準 ${format(th)}以上`,
    industryTopPercent: roundOrNull(tops[metric]),
  };
}

/** 働きやすさ: 平均勤続年数 ≥ 基準 かつ（会社・基準ともに値があれば）男性育休取得率 ≥ 基準 */
function workstyleResult(c: Company, ctx: JudgeContext, tops: TopPercents): CriterionResult {
  const tenure = c.averageTenureYears;
  const tenureTh = ctx.thresholds.tenure;
  const leave = c.maleParentalLeaveRate;
  const leaveTh = ctx.thresholds.maleLeave;
  const checks: boolean[] = [];
  if (tenure !== null && tenureTh !== null) checks.push(tenure >= tenureTh);
  // 育休は「取れていれば」加味する。データが無いことでは落とさない
  if (tenure !== null && tenureTh !== null && leave !== null && leaveTh !== null) {
    checks.push(leave >= leaveTh);
  }
  const values: string[] = [];
  if (tenure !== null) {
    values.push(`平均勤続年数 ${years(tenure)}`);
    if (leave !== null) values.push(`男性育休取得率 ${pct(leave)}`);
  }
  const ths: string[] = [];
  if (tenureTh !== null) {
    ths.push(`平均勤続年数 ${years(tenureTh)}以上`);
    if (leaveTh !== null && (leave !== null || tenure === null)) {
      ths.push(`男性育休取得率 ${pct(leaveTh)}以上`);
    }
  }
  return {
    key: "workstyle",
    status: checks.length === 0 ? "nodata" : statusOf(checks.every(Boolean)),
    valueText: values.length === 0 ? NO_DATA : values.join("・"),
    thresholdText: ths.length === 0 ? `基準 ${NO_DATA}` : `基準 ${ths.join("・")}`,
    industryTopPercent: roundOrNull(tops.tenure),
  };
}

function recentIncome(c: Company): number[] {
  return c.netIncomeHistory.slice(-STABILITY_PERIODS).filter((x): x is number => x !== null);
}

function lossCount(c: Company): number {
  return recentIncome(c).filter((x) => x < 0).length;
}

function stabilityResult(c: Company): CriterionResult {
  const data = recentIncome(c);
  const nodata = data.length < STABILITY_MIN_DATA_PERIODS;
  const losses = lossCount(c);
  return {
    key: "stability",
    status: nodata ? "nodata" : statusOf(losses < LOSS_PERIODS_LIMIT),
    valueText: nodata ? NO_DATA : `直近${STABILITY_PERIODS}期のうち当期純損失 ${losses}期`,
    thresholdText: `基準 当期純損失が${LOSS_PERIODS_LIMIT}期未満（直近${STABILITY_PERIODS}期）`,
    industryTopPercent: null,
  };
}

function violationResult(c: Company): CriterionResult {
  const n = c.violations.length;
  return {
    key: "violation",
    status: statusOf(n === 0),
    valueText: n === 0 ? "公表事案 なし" : `公表事案 ${n}件`,
    thresholdText: "基準 公表事案なし",
    industryTopPercent: null,
  };
}

function detectRedFlags(c: Company): RedFlag[] {
  const flags: RedFlag[] = [];
  if (lossCount(c) >= LOSS_PERIODS_LIMIT) flags.push("consecutiveLosses");
  if (c.goingConcernNote === true) flags.push("goingConcern");
  const scale = c.consolidatedEmployees ?? c.employees;
  if (scale !== null && scale < TOO_SMALL_EMPLOYEES) flags.push("tooSmall");
  if (
    c.averageAge !== null &&
    c.averageTenureYears !== null &&
    c.averageAge < HIGH_TURNOVER_AGE &&
    c.averageTenureYears < HIGH_TURNOVER_TENURE_YEARS
  ) {
    flags.push("highTurnoverSign");
  }
  return flags;
}

interface CriterionDef {
  key: CriterionKey;
  judge: (c: Company, ctx: JudgeContext, tops: TopPercents) => CriterionResult;
  /** スコアに使う業種内順位（上位%）。対象外なら省略 */
  scoreTopPercent?: (tops: TopPercents) => number | null;
}

/** 判定項目の定義（表示順）。ここに足せば判定・項目数・スコアに反映される */
const CRITERIA: readonly CriterionDef[] = [
  {
    key: "salary",
    judge: (c, ctx, tops) =>
      higherIsBetterResult("salary", "salary", "平均年収", man, c, ctx, tops),
    scoreTopPercent: (tops) => tops.salary,
  },
  { key: "stability", judge: (c) => stabilityResult(c) },
  { key: "workstyle", judge: workstyleResult, scoreTopPercent: (tops) => tops.tenure },
  { key: "violation", judge: (c) => violationResult(c) },
];

export function judgeCompany(company: Company, ctx: JudgeContext): Judgment {
  // 業種内順位は指標ごとに1回だけ計算する（丸め前の値をスコアにも使う）
  const tops: TopPercents = {
    salary: topPercent(company, "salary", ctx),
    tenure: topPercent(company, "tenure", ctx),
    maleLeave: topPercent(company, "maleLeave", ctx),
  };
  const criteria = CRITERIA.map((d) => d.judge(company, ctx, tops));
  const redFlags = detectRedFlags(company);
  const passedCount = criteria.filter((r) => r.status === "pass").length;
  const verdict: Verdict =
    company.violations.length > 0 || redFlags.length > 0
      ? "caution"
      : passedCount === criteria.length
        ? "ok"
        : "conditional";

  const goodness = CRITERIA.map((d) => d.scoreTopPercent?.(tops) ?? null)
    .filter((x): x is number => x !== null)
    .map((t) => PERCENT_MAX - t);
  let score = passedCount * SCORE_PER_PASSED + (avg(goodness) ?? 0);
  if (verdict === "caution") score -= SCORE_CAUTION_PENALTY;

  return { verdict, passedCount, totalCount: criteria.length, criteria, redFlags, score };
}
