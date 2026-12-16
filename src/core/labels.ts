import { HIGH_TURNOVER_AGE, HIGH_TURNOVER_TENURE_YEARS, TOO_SMALL_EMPLOYEES } from "./constants";
import type { CriterionKey, RedFlag, Verdict } from "./types";

export const CRITERION_LABELS: Record<CriterionKey, string> = {
  salary: "平均年収",
  stability: "純損益",
  workstyle: "勤続・育休",
  violation: "公表事案",
};

export const VERDICT_LABELS: Record<Verdict, string> = {
  ok: "条件クリア",
  conditional: "一部クリア",
  caution: "確認事項あり",
};

/** 確認しておきたい点。企業を評価する語は使わず、公開データ上の事実だけを書く */
export const RED_FLAG_LABELS: Record<RedFlag, string> = {
  consecutiveLosses: "直近3期のうち2期以上で当期純損失",
  goingConcern: "有価証券報告書に「継続企業の前提に関する注記」の記載あり",
  tooSmall: `従業員数が${TOO_SMALL_EMPLOYEES}人未満`,
  highTurnoverSign: `平均年齢${HIGH_TURNOVER_AGE}歳未満かつ平均勤続年数${HIGH_TURNOVER_TENURE_YEARS}年未満`,
};
