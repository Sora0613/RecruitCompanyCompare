import { describe, expect, it } from "vitest";
import { ADJUSTABLE_CRITERIA, CRITERION_LABELS, DEFAULT_SETTINGS, RED_FLAG_LABELS, VERDICT_LABELS } from "./index";

describe("labels", () => {
  it("CRITERION_LABELS", () => {
    expect(CRITERION_LABELS).toEqual({
      salary: "給与", holiday: "休み", stability: "安定", tenure: "定着", violation: "法令違反",
    });
  });
  it("VERDICT_LABELS", () => {
    expect(VERDICT_LABELS).toEqual({ ok: "応募OK", conditional: "条件つきでOK", caution: "要注意" });
  });
  it("RED_FLAG_LABELS は4種すべて非空で、損益の説明を含む", () => {
    expect(Object.keys(RED_FLAG_LABELS).sort()).toEqual(["consecutiveLosses", "goingConcern", "highTurnoverSign", "tooSmall"]);
    expect(RED_FLAG_LABELS.consecutiveLosses).toBe("直近3期のうち2期以上が赤字");
    for (const v of Object.values(RED_FLAG_LABELS)) expect(v.length).toBeGreaterThan(0);
  });
  it("DEFAULT_SETTINGS はすべて normal", () => {
    expect(DEFAULT_SETTINGS.strictness).toEqual({ salary: "normal", holiday: "normal", tenure: "normal" });
  });
  it("ラベルに絵文字を含まない", () => {
    const all = [...Object.values(CRITERION_LABELS), ...Object.values(VERDICT_LABELS), ...Object.values(RED_FLAG_LABELS)];
    for (const l of all) expect(l).not.toMatch(/\p{Extended_Pictographic}/u);
  });
  it("ADJUSTABLE_CRITERIA は stability を含まない", () => {
    expect([...ADJUSTABLE_CRITERIA]).toEqual(["salary", "holiday", "tenure"]);
  });
});
