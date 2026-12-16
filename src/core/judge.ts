import {
  HIGH_TURNOVER_AGE,
  HIGH_TURNOVER_TENURE_YEARS,
  INDUSTRY_MIN_COMPANIES,
  LOSS_PERIODS_LIMIT,
  PERCENTILE_HIGHER_IS_BETTER,
  PERCENTILE_LOWER_IS_BETTER,
  SCORE_CAUTION_PENALTY,
  SCORE_PER_PASSED,
  STABILITY_MIN_DATA_PERIODS,
  STABILITY_PERIODS,
  TOO_SMALL_EMPLOYEES,
  TOTAL_CRITERIA,
  YEN_PER_MAN,
} from "./constants";
import { percentile } from "./percentile";
import type {
  Company,
  CriterionResult,
  CriterionStatus,
  Judgment,
  RedFlag,
  UserSettings,
  Verdict,
} from "./types";

type Metric = "salary" | "tenure" | "overtime" | "paidLeave";

const NO_DATA = "データなし";

function metricValue(c: Company, m: Metric): number | null {
  switch (m) {
    case "salary":
      return c.averageAnnualSalaryYen;
    case "tenure":
      return c.averageTenureYears;
    case "overtime":
      return c.overtimeHoursPerMonth;
    case "paidLeave":
      return c.paidLeaveRate;
  }
}

const METRICS: readonly Metric[] = ["salary", "tenure", "overtime", "paidLeave"];
/** 低いほど良い指標 */
const LOWER_IS_BETTER: Record<Metric, boolean> = {
  salary: false,
  tenure: false,
  overtime: true,
  paidLeave: false,
};

/** 基準値・業種別分布を事前計算したもの */
export interface JudgeContext {
  /** 指標ごとの基準値。全社 null なら null */
  thresholds: Record<Metric, number | null>;
  /** 業種 → 指標 → 値のある会社の値 */
  industryValues: Map<string, Record<Metric, number[]>>;
}

export function createJudgeContext(companies: Company[], settings: UserSettings): JudgeContext {
  const s = settings.strictness;
  const strictnessOf: Record<Metric, "loose" | "normal" | "strict"> = {
    salary: s.salary,
    tenure: s.tenure,
    overtime: s.holiday,
    paidLeave: s.holiday,
  };
  const industryValues = new Map<string, Record<Metric, number[]>>();
  const all: Record<Metric, number[]> = { salary: [], tenure: [], overtime: [], paidLeave: [] };
  for (const c of companies) {
    let iv = industryValues.get(c.industry);
    if (!iv) {
      iv = { salary: [], tenure: [], overtime: [], paidLeave: [] };
      industryValues.set(c.industry, iv);
    }
    for (const m of METRICS) {
      const v = metricValue(c, m);
      if (v !== null) {
        all[m].push(v);
        iv[m].push(v);
      }
    }
  }
  const thresholds = {} as Record<Metric, number | null>;
  for (const m of METRICS) {
    const table = LOWER_IS_BETTER[m] ? PERCENTILE_LOWER_IS_BETTER : PERCENTILE_HIGHER_IS_BETTER;
    thresholds[m] = percentile(all[m], table[strictnessOf[m]]);
  }
  return { thresholds, industryValues };
}

/** 業種内で上位何%か（0〜100）。比較できなければ null */
function topPercent(c: Company, m: Metric, ctx: JudgeContext): number | null {
  const v = metricValue(c, m);
  if (v === null) return null;
  const values = ctx.industryValues.get(c.industry)?.[m];
  if (!values || values.length < INDUSTRY_MIN_COMPANIES) return null;
  const lower = LOWER_IS_BETTER[m];
  const better = values.filter((x) => (lower ? x < v : x > v)).length;
  return Math.min(100, ((better + 1) / values.length) * 100);
}

function avg(xs: number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
}

const man = (yen: number): string => `${Math.round(yen / YEN_PER_MAN)}万円`;
const hours = (h: number): string => `月${Math.round(h)}時間`;
const years = (y: number): string => `${y.toFixed(1)}年`;
const pct = (p: number): string => `${Math.round(p)}%`;

function statusOf(ok: boolean): CriterionStatus {
  return ok ? "pass" : "fail";
}

function salaryResult(c: Company, ctx: JudgeContext): CriterionResult {
  const v = c.averageAnnualSalaryYen;
  const th = ctx.thresholds.salary;
  return {
    key: "salary",
    status: v === null || th === null ? "nodata" : statusOf(v >= th),
    valueText: v === null ? NO_DATA : `平均年収 ${man(v)}`,
    thresholdText: th === null ? `基準 ${NO_DATA}` : `基準 ${man(th)}以上`,
    industryTopPercent: roundOrNull(topPercent(c, "salary", ctx)),
  };
}

function tenureResult(c: Company, ctx: JudgeContext): CriterionResult {
  const v = c.averageTenureYears;
  const th = ctx.thresholds.tenure;
  return {
    key: "tenure",
    status: v === null || th === null ? "nodata" : statusOf(v >= th),
    valueText: v === null ? NO_DATA : `平均勤続年数 ${years(v)}`,
    thresholdText: th === null ? `基準 ${NO_DATA}` : `基準 ${years(th)}以上`,
    industryTopPercent: roundOrNull(topPercent(c, "tenure", ctx)),
  };
}

function holidayResult(c: Company, ctx: JudgeContext): CriterionResult {
  const ot = c.overtimeHoursPerMonth;
  const pl = c.paidLeaveRate;
  const otTh = ctx.thresholds.overtime;
  const plTh = ctx.thresholds.paidLeave;
  const checks: boolean[] = [];
  if (ot !== null && otTh !== null) checks.push(ot <= otTh);
  if (pl !== null && plTh !== null) checks.push(pl >= plTh);
  const values: string[] = [];
  if (ot !== null) values.push(`残業 ${hours(ot)}`);
  if (pl !== null) values.push(`有給取得率 ${pct(pl)}`);
  const ths: string[] = [];
  if (otTh !== null) ths.push(`残業 ${hours(otTh)}以下`);
  if (plTh !== null) ths.push(`有給取得率 ${pct(plTh)}以上`);
  const tops = [topPercent(c, "overtime", ctx), topPercent(c, "paidLeave", ctx)].filter(
    (x): x is number => x !== null,
  );
  return {
    key: "holiday",
    status: checks.length === 0 ? "nodata" : statusOf(checks.every(Boolean)),
    valueText: values.length === 0 ? NO_DATA : values.join("・"),
    thresholdText: ths.length === 0 ? `基準 ${NO_DATA}` : `基準 ${ths.join("・")}`,
    industryTopPercent: roundOrNull(avg(tops)),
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
    valueText: nodata ? NO_DATA : `直近${STABILITY_PERIODS}期のうち赤字 ${losses}期`,
    thresholdText: `基準 赤字が${LOSS_PERIODS_LIMIT}期未満（直近${STABILITY_PERIODS}期）`,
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

function roundOrNull(x: number | null): number | null {
  return x === null ? null : Math.round(x);
}

function detectRedFlags(c: Company): RedFlag[] {
  const flags: RedFlag[] = [];
  if (lossCount(c) >= LOSS_PERIODS_LIMIT) flags.push("consecutiveLosses");
  if (c.goingConcernNote === true) flags.push("goingConcern");
  if (c.employees !== null && c.employees < TOO_SMALL_EMPLOYEES) flags.push("tooSmall");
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

export function judgeCompany(company: Company, ctx: JudgeContext): Judgment {
  const criteria = [
    salaryResult(company, ctx),
    holidayResult(company, ctx),
    stabilityResult(company),
    tenureResult(company, ctx),
    violationResult(company),
  ];
  const redFlags = detectRedFlags(company);
  const passedCount = criteria.filter((r) => r.status === "pass").length;
  const verdict: Verdict =
    company.violations.length > 0 || redFlags.length > 0
      ? "caution"
      : passedCount === TOTAL_CRITERIA
        ? "ok"
        : "conditional";

  // スコアは丸め前の順位から計算する
  const goodness = [
    topPercent(company, "salary", ctx),
    avg(
      [topPercent(company, "overtime", ctx), topPercent(company, "paidLeave", ctx)].filter(
        (x): x is number => x !== null,
      ),
    ),
    topPercent(company, "tenure", ctx),
  ]
    .filter((x): x is number => x !== null)
    .map((t) => 100 - t);
  let score = passedCount * SCORE_PER_PASSED + (avg(goodness) ?? 0);
  if (verdict === "caution") score -= SCORE_CAUTION_PENALTY;

  return { verdict, passedCount, totalCount: TOTAL_CRITERIA, criteria, redFlags, score };
}
