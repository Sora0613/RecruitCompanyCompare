import { describe, expect, it } from "vitest";
import { CRITERION_LABELS, RED_FLAG_LABELS, VERDICT_LABELS, DEFAULT_SETTINGS } from "./index";

describe("labels", () => {
  it("CRITERION_LABELS", () => {
    expect(CRITERION_LABELS).toEqual({
      salary: "給与", holiday: "休み", stability: "安定", tenure: "定着", violation: "法令違反",
    });
  });
  it("VERDICT_LABELS", () => {
    expect(VERDICT_LABELS).toEqual({ ok: "✅ 応募OK", conditional: "🟡 条件つきでOK", caution: "⛔ 要注意" });
  });
  it("RED_FLAG_LABELS は4種すべて非空で、損益の説明を含む", () => {
    expect(Object.keys(RED_FLAG_LABELS).sort()).toEqual(["consecutiveLosses", "goingConcern", "highTurnoverSign", "tooSmall"]);
    expect(RED_FLAG_LABELS.consecutiveLosses).toBe("直近3期のうち2期以上が赤字");
    for (const v of Object.values(RED_FLAG_LABELS)) expect(v.length).toBeGreaterThan(0);
  });
  it("DEFAULT_SETTINGS はすべて normal", () => {
    expect(DEFAULT_SETTINGS.strictness).toEqual({ salary: "normal", holiday: "normal", stability: "normal", tenure: "normal" });
  });
});
