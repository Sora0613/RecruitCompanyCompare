import { describe, expect, it } from "vitest";
import { ADJUSTABLE_CRITERIA, CRITERION_LABELS, DEFAULT_SETTINGS, RED_FLAG_LABELS, VERDICT_LABELS } from "./index";

describe("labels", () => {
  it("CRITERION_LABELS", () => {
    expect(CRITERION_LABELS).toEqual({
      salary: "平均年収", stability: "純損益", workstyle: "勤続・育休", violation: "公表事案",
    });
  });
  it("VERDICT_LABELS", () => {
    expect(VERDICT_LABELS).toEqual({ ok: "条件クリア", conditional: "一部クリア", caution: "確認事項あり" });
  });
  it("RED_FLAG_LABELS はデータの事実だけを述べる中立表現", () => {
    expect(RED_FLAG_LABELS).toEqual({
      consecutiveLosses: "直近3期のうち2期以上で当期純損失",
      goingConcern: "有価証券報告書に「継続企業の前提に関する注記」の記載あり",
      tooSmall: "従業員数が100人未満",
      highTurnoverSign: "平均年齢30歳未満かつ平均勤続年数3年未満",
    });
  });
  it("ラベルに評価的・断定的な語を含まない", () => {
    const all = [...Object.values(CRITERION_LABELS), ...Object.values(VERDICT_LABELS), ...Object.values(RED_FLAG_LABELS)];
    for (const l of all) expect(l).not.toMatch(/変な|ブラック|怪しい|疑わしい|危険|要注意|悪い|可能性/);
  });
  it("DEFAULT_SETTINGS はすべて normal", () => {
    expect(DEFAULT_SETTINGS.strictness).toEqual({ salary: "normal", workstyle: "normal" });
  });
  it("ラベルに絵文字を含まない", () => {
    const all = [...Object.values(CRITERION_LABELS), ...Object.values(VERDICT_LABELS), ...Object.values(RED_FLAG_LABELS)];
    for (const l of all) expect(l).not.toMatch(/\p{Extended_Pictographic}/u);
  });
  it("ADJUSTABLE_CRITERIA は stability を含まない", () => {
    expect([...ADJUSTABLE_CRITERIA]).toEqual(["salary", "workstyle"]);
  });
});
