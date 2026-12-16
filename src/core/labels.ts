import { HIGH_TURNOVER_AGE, HIGH_TURNOVER_TENURE_YEARS, TOO_SMALL_EMPLOYEES } from "./constants";
import type { CriterionKey, RedFlag, Verdict } from "./types";

export const CRITERION_LABELS: Record<CriterionKey, string> = {
  salary: "給与",
  holiday: "休み",
  stability: "安定",
  tenure: "定着",
  violation: "法令違反",
};

export const VERDICT_LABELS: Record<Verdict, string> = {
  ok: "✅ 応募OK",
  conditional: "🟡 条件つきでOK",
  caution: "⛔ 要注意",
};

export const RED_FLAG_LABELS: Record<RedFlag, string> = {
  consecutiveLosses: "直近3期のうち2期以上が赤字",
  goingConcern: "「会社を続けられるか疑わしい」との注記あり",
  tooSmall: `従業員が${TOO_SMALL_EMPLOYEES}人未満`,
  highTurnoverSign: `平均年齢${HIGH_TURNOVER_AGE}歳未満で勤続${HIGH_TURNOVER_TENURE_YEARS}年未満（人の入れ替わりが多い可能性）`,
};
