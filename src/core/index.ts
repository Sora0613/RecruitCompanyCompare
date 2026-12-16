import type { UserSettings } from "./types";

export const DEFAULT_SETTINGS: UserSettings = {
  strictness: { salary: "normal", holiday: "normal", stability: "normal", tenure: "normal" },
};

export { normalizeForSearch } from "./normalize";
export { searchCompanies } from "./search";
export { percentile } from "./percentile";
export { createJudgeContext, judgeCompany } from "./judge";
export type { JudgeContext } from "./judge";
export { CRITERION_LABELS, RED_FLAG_LABELS, VERDICT_LABELS } from "./labels";
export * from "./types";
