import type { AdjustableKey, Strictness, UserSettings } from "./types";

/** 判定ロジックの数値はすべてここに集約する（docs/SPEC.md「判定ルール」参照） */

/** 高いほど良い項目（平均年収・平均勤続年数・有給取得率）の基準パーセンタイル */
export const PERCENTILE_HIGHER_IS_BETTER: Record<Strictness, number> = {
  loose: 40,
  normal: 50,
  strict: 60,
};

/** 低いほど良い項目（残業時間）の基準パーセンタイル */
export const PERCENTILE_LOWER_IS_BETTER: Record<Strictness, number> = {
  loose: 60,
  normal: 50,
  strict: 40,
};

/** 安定: 直近何期を見るか */
export const STABILITY_PERIODS = 3;
/** 安定: 値のある期がこれ未満なら nodata */
export const STABILITY_MIN_DATA_PERIODS = 2;
/** 赤字がこの期数以上なら fail / RedFlag(consecutiveLosses) */
export const LOSS_PERIODS_LIMIT = 2;

/** tooSmall: 従業員数がこれ未満 */
export const TOO_SMALL_EMPLOYEES = 100;
/** highTurnoverSign: 平均年齢がこれ未満 かつ 平均勤続年数がこれ未満 */
export const HIGH_TURNOVER_AGE = 30;
export const HIGH_TURNOVER_TENURE_YEARS = 3;

/** 業種内順位を出すのに必要な、値のある会社数の下限 */
export const INDUSTRY_MIN_COMPANIES = 5;

/** スコア */
export const SCORE_PER_PASSED = 1000;
export const SCORE_CAUTION_PENALTY = 100000;

/** パーセント表記の上限 */
export const PERCENT_MAX = 100;

/** 厳しさを調整できる判定項目（stability / violation は固定判定） */
export const ADJUSTABLE_CRITERIA = ["salary", "holiday", "tenure"] as const satisfies readonly AdjustableKey[];

export const DEFAULT_SETTINGS: UserSettings = {
  strictness: { salary: "normal", holiday: "normal", tenure: "normal" },
};

/** 検索の最大件数 */
export const SEARCH_MAX_RESULTS = 20;

/** 円 → 万円 */
export const YEN_PER_MAN = 10000;
