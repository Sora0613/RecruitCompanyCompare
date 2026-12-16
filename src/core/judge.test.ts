import { describe, expect, it } from "vitest";
import { createJudgeContext, judgeCompany } from "./judge";
import { DEFAULT_SETTINGS } from "./index";
import { makeCompany } from "./test-helpers";
import type { Company, UserSettings } from "./types";

/** 業種 A に 10社。給与 400..850万(50万刻み)、勤続 1..10年、残業 5..50h、有給 10..100% */
function industryA(): Company[] {
  return Array.from({ length: 10 }, (_, i) =>
    makeCompany({
      edinetCode: `A${i}`,
      industry: "A",
      averageAnnualSalaryYen: (400 + i * 50) * 10000,
      averageTenureYears: i + 1,
      overtimeHoursPerMonth: (i + 1) * 5,
      paidLeaveRate: (i + 1) * 10,
      employees: 500,
      averageAge: 40,
      netIncomeHistory: [1, 1, 1],
    }),
  );
}
const strictness = (s: "loose" | "normal" | "strict"): UserSettings => ({
  strictness: { salary: s, holiday: s, tenure: s },
});
const crit = (j: ReturnType<typeof judgeCompany>, key: string) => j.criteria.find((c) => c.key === key)!;

describe("基準値と pass/fail 境界", () => {
  const companies = industryA();
  // 給与 中央値 = 400+4.5*50 = 625万。
  it("給与: 基準ちょうどは pass（>=）", () => {
    const ctx = createJudgeContext(companies, DEFAULT_SETTINGS);
    const c = makeCompany({ averageAnnualSalaryYen: 6_250_000 });
    expect(crit(judgeCompany(c, ctx), "salary").status).toBe("pass");
    const d = makeCompany({ averageAnnualSalaryYen: 6_249_999 });
    expect(crit(judgeCompany(d, ctx), "salary").status).toBe("fail");
  });
  it("厳しさで基準が変わる（給与 loose 40% / strict 60%）", () => {
    // 40%: rank 3.6 → 550 + .6*50 = 580万 / 60%: rank 5.4 → 650+.4*50... = 400+5*50=650,+0.4*50=670
    const loose = createJudgeContext(companies, strictness("loose"));
    const strict = createJudgeContext(companies, strictness("strict"));
    const c = makeCompany({ averageAnnualSalaryYen: 6_300_000 });
    expect(crit(judgeCompany(c, loose), "salary").status).toBe("pass");
    expect(crit(judgeCompany(c, strict), "salary").status).toBe("fail");
    expect(crit(judgeCompany(c, loose), "salary").thresholdText).toBe("基準 580万円以上");
    expect(crit(judgeCompany(c, strict), "salary").thresholdText).toBe("基準 670万円以上");
  });
  it("残業は低いほど良い。strict は 40% 以下", () => {
    // 残業 5..50: 40% → rank 3.6 → 20+.6*5 = 23
    const strict = createJudgeContext(companies, strictness("strict"));
    const ok = makeCompany({ overtimeHoursPerMonth: 23, paidLeaveRate: 100 });
    const ng = makeCompany({ overtimeHoursPerMonth: 23.1, paidLeaveRate: 100 });
    expect(crit(judgeCompany(ok, strict), "holiday").status).toBe("pass");
    expect(crit(judgeCompany(ng, strict), "holiday").status).toBe("fail");
  });
  it("休み: 残業は良くても有給が基準未満なら fail", () => {
    const ctx = createJudgeContext(companies, DEFAULT_SETTINGS);
    const c = makeCompany({ overtimeHoursPerMonth: 1, paidLeaveRate: 1 });
    expect(crit(judgeCompany(c, ctx), "holiday").status).toBe("fail");
  });
  it("休み: 片方だけ値があればその片方で判定", () => {
    const ctx = createJudgeContext(companies, DEFAULT_SETTINGS);
    const a = makeCompany({ overtimeHoursPerMonth: 1 });
    const b = makeCompany({ paidLeaveRate: 1 });
    expect(crit(judgeCompany(a, ctx), "holiday").status).toBe("pass");
    expect(crit(judgeCompany(b, ctx), "holiday").status).toBe("fail");
  });
  it("休み: 両方 null は nodata / valueText はデータなし", () => {
    const ctx = createJudgeContext(companies, DEFAULT_SETTINGS);
    const r = crit(judgeCompany(makeCompany(), ctx), "holiday");
    expect(r.status).toBe("nodata");
    expect(r.valueText).toBe("データなし");
  });
  it("勤続: 基準ちょうどは pass", () => {
    const ctx = createJudgeContext(companies, DEFAULT_SETTINGS); // 中央値 5.5
    expect(crit(judgeCompany(makeCompany({ averageTenureYears: 5.5 }), ctx), "tenure").status).toBe("pass");
    expect(crit(judgeCompany(makeCompany({ averageTenureYears: 5.4 }), ctx), "tenure").status).toBe("fail");
  });
  it("値が null の項目は nodata", () => {
    const ctx = createJudgeContext(companies, DEFAULT_SETTINGS);
    const j = judgeCompany(makeCompany(), ctx);
    expect(crit(j, "salary").status).toBe("nodata");
    expect(crit(j, "salary").valueText).toBe("データなし");
    expect(crit(j, "tenure").status).toBe("nodata");
  });
  it("全社 null の項目は基準なし → nodata（落ちない）", () => {
    const ctx = createJudgeContext([makeCompany(), makeCompany()], DEFAULT_SETTINGS);
    const j = judgeCompany(makeCompany({ averageAnnualSalaryYen: 5_000_000 }), ctx);
    expect(crit(j, "salary").status).toBe("nodata");
    expect(crit(j, "salary").valueText).toBe("平均年収 500万円");
  });
  it("空の会社配列でも落ちない", () => {
    const ctx = createJudgeContext([], DEFAULT_SETTINGS);
    expect(judgeCompany(makeCompany(), ctx).totalCount).toBe(5);
  });
});

describe("表示テキスト", () => {
  const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
  it("給与は万円単位で四捨五入", () => {
    const r = crit(judgeCompany(makeCompany({ averageAnnualSalaryYen: 7_204_999 }), ctx), "salary");
    expect(r.valueText).toBe("平均年収 720万円");
    expect(crit(judgeCompany(makeCompany({ averageAnnualSalaryYen: 7_205_000 }), ctx), "salary").valueText).toBe("平均年収 721万円");
  });
  it("勤続は小数1桁の年", () => {
    const r = crit(judgeCompany(makeCompany({ averageTenureYears: 14.23 }), ctx), "tenure");
    expect(r.valueText).toBe("平均勤続年数 14.2年");
    expect(r.thresholdText).toBe("基準 5.5年以上");
  });
  it("休みは残業と有給を1文に", () => {
    const r = crit(judgeCompany(makeCompany({ overtimeHoursPerMonth: 12, paidLeaveRate: 70 }), ctx), "holiday");
    expect(r.valueText).toBe("残業 月12時間・有給取得率 70%");
    expect(r.thresholdText).toBe("基準 残業 月28時間以下・有給取得率 55%以上");
  });
  it("休みは片方のみでもその片方だけ表示", () => {
    const r = crit(judgeCompany(makeCompany({ overtimeHoursPerMonth: 12 }), ctx), "holiday");
    expect(r.valueText).toBe("残業 月12時間");
  });
  it("法令違反の表示", () => {
    const none = crit(judgeCompany(makeCompany(), ctx), "violation");
    expect(none.status).toBe("pass");
    expect(none.valueText).toBe("公表事案 なし");
    const v = { publishedDate: "2025-01-01", bureau: "東京労働局", law: "労基法", summary: "x" };
    const some = crit(judgeCompany(makeCompany({ violations: [v, v] }), ctx), "violation");
    expect(some.status).toBe("fail");
    expect(some.valueText).toBe("公表事案 2件");
    expect(some.industryTopPercent).toBeNull();
  });
  it("criteria は5項目・順序固定", () => {
    expect(judgeCompany(makeCompany(), ctx).criteria.map((c) => c.key)).toEqual([
      "salary", "holiday", "stability", "tenure", "violation",
    ]);
  });
});

describe("安定（純利益）", () => {
  const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
  const st = (h: (number | null)[]) => judgeCompany(makeCompany({ netIncomeHistory: h }), ctx);
  it("赤字1期は pass", () => {
    expect(crit(st([1, -1, 1]), "stability").status).toBe("pass");
  });
  it("赤字2期は fail かつ RedFlag", () => {
    const j = st([1, -1, -1]);
    expect(crit(j, "stability").status).toBe("fail");
    expect(j.redFlags).toContain("consecutiveLosses");
  });
  it("0 は赤字ではない", () => {
    expect(crit(st([0, 0, 0]), "stability").status).toBe("pass");
  });
  it("直近3期だけを見る（古い赤字は無視）", () => {
    expect(crit(st([-1, -1, 1, 1, 1]), "stability").status).toBe("pass");
  });
  it("値が2期未満は nodata", () => {
    expect(crit(st([1]), "stability").status).toBe("nodata");
    expect(crit(st([]), "stability").status).toBe("nodata");
    expect(crit(st([null, null, 1]), "stability").status).toBe("nodata");
  });
  it("2期分の値があれば判定でき、null は赤字に数えない", () => {
    expect(crit(st([null, -1, 1]), "stability").status).toBe("pass");
    expect(crit(st([null, -1, -1]), "stability").status).toBe("fail");
  });
  it("valueText", () => {
    expect(crit(st([1, -1, 1]), "stability").valueText).toBe("直近3期のうち赤字 1期");
    expect(crit(st([]), "stability").valueText).toBe("データなし");
  });
});

describe("RedFlag と Verdict", () => {
  const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
  /** 5項目すべて pass になる会社 */
  const good = () =>
    makeCompany({
      averageAnnualSalaryYen: 9_000_000,
      averageTenureYears: 10,
      overtimeHoursPerMonth: 1,
      paidLeaveRate: 100,
      employees: 500,
      averageAge: 40,
      netIncomeHistory: [1, 1, 1],
    });
  it("すべて pass で ok", () => {
    const j = judgeCompany(good(), ctx);
    expect(j.verdict).toBe("ok");
    expect(j.passedCount).toBe(5);
    expect(j.redFlags).toEqual([]);
  });
  it("nodata があれば conditional", () => {
    const j = judgeCompany({ ...good(), averageTenureYears: null }, ctx);
    expect(j.verdict).toBe("conditional");
  });
  it("fail があれば conditional", () => {
    const j = judgeCompany({ ...good(), averageAnnualSalaryYen: 1 }, ctx);
    expect(j.verdict).toBe("conditional");
  });
  it("GC注記ありは goingConcern で caution", () => {
    const j = judgeCompany({ ...good(), goingConcernNote: true }, ctx);
    expect(j.redFlags).toEqual(["goingConcern"]);
    expect(j.verdict).toBe("caution");
  });
  it("GC注記 false/null はフラグなし", () => {
    expect(judgeCompany({ ...good(), goingConcernNote: false }, ctx).redFlags).toEqual([]);
    expect(judgeCompany({ ...good(), goingConcernNote: null }, ctx).redFlags).toEqual([]);
  });
  it("従業員99人は tooSmall、100人は対象外、null も対象外", () => {
    expect(judgeCompany({ ...good(), employees: 99 }, ctx).redFlags).toEqual(["tooSmall"]);
    expect(judgeCompany({ ...good(), employees: 100 }, ctx).redFlags).toEqual([]);
    expect(judgeCompany({ ...good(), employees: null }, ctx).redFlags).toEqual([]);
  });
  it("highTurnoverSign: 年齢<30 かつ 勤続<3", () => {
    const f = (age: number | null, ten: number | null) =>
      judgeCompany({ ...good(), averageAge: age, averageTenureYears: ten }, ctx).redFlags;
    expect(f(29.9, 2.9)).toEqual(["highTurnoverSign"]);
    expect(f(30, 2.9)).toEqual([]);
    expect(f(29.9, 3)).toEqual([]);
    expect(f(null, 2)).toEqual([]);
    expect(f(25, null)).toEqual([]);
  });
  it("公表事案ありは RedFlag なしでも caution", () => {
    const v = { publishedDate: "2025-01-01", bureau: "東京労働局", law: "労基法", summary: "x" };
    const j = judgeCompany({ ...good(), violations: [v] }, ctx);
    expect(j.redFlags).toEqual([]);
    expect(j.verdict).toBe("caution");
  });
  it("複数フラグは定義順", () => {
    const j = judgeCompany(
      { ...good(), goingConcernNote: true, employees: 10, netIncomeHistory: [-1, -1, -1] },
      ctx,
    );
    expect(j.redFlags).toEqual(["consecutiveLosses", "goingConcern", "tooSmall"]);
  });
});

describe("業種内順位とスコア", () => {
  it("上位%（高いほど良い）: 1位は 10%、最下位は 100%", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    const top = judgeCompany(makeCompany({ industry: "A", averageAnnualSalaryYen: 8_500_000 }), ctx);
    expect(crit(top, "salary").industryTopPercent).toBe(10);
    const bottom = judgeCompany(makeCompany({ industry: "A", averageAnnualSalaryYen: 1 }), ctx);
    expect(crit(bottom, "salary").industryTopPercent).toBe(100);
  });
  it("残業は向きを反転（少ないほど上位）", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    const j = judgeCompany(makeCompany({ industry: "A", overtimeHoursPerMonth: 5 }), ctx);
    expect(crit(j, "holiday").industryTopPercent).toBe(10);
    const k = judgeCompany(makeCompany({ industry: "A", overtimeHoursPerMonth: 100 }), ctx);
    expect(crit(k, "holiday").industryTopPercent).toBe(100);
  });
  it("休みは残業・有給の順位の平均", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    // 残業5 → 10%、有給10 → 100% → 平均 55%
    const j = judgeCompany(makeCompany({ industry: "A", overtimeHoursPerMonth: 5, paidLeaveRate: 10 }), ctx);
    expect(crit(j, "holiday").industryTopPercent).toBe(55);
  });
  it("同値は同順位（厳密に良い会社の数 + 1）", () => {
    const cs = Array.from({ length: 5 }, (_, i) =>
      makeCompany({ industry: "B", averageAnnualSalaryYen: i < 3 ? 5_000_000 : 4_000_000 }),
    );
    const ctx = createJudgeContext(cs, DEFAULT_SETTINGS);
    const j = judgeCompany(cs[0]!, ctx);
    expect(crit(j, "salary").industryTopPercent).toBe(20);
  });
  it("業種内で値のある会社が5社未満なら null", () => {
    const cs = Array.from({ length: 4 }, (_, i) =>
      makeCompany({ industry: "C", averageAnnualSalaryYen: (400 + i) * 10000 }),
    );
    const ctx = createJudgeContext(cs, DEFAULT_SETTINGS);
    expect(crit(judgeCompany(cs[0]!, ctx), "salary").industryTopPercent).toBeNull();
  });
  it("値のある会社がちょうど5社なら計算する（null の会社は数えない）", () => {
    const cs = [
      ...Array.from({ length: 5 }, (_, i) => makeCompany({ industry: "D", averageAnnualSalaryYen: (400 + i) * 10000 })),
      makeCompany({ industry: "D" }),
    ];
    const ctx = createJudgeContext(cs, DEFAULT_SETTINGS);
    expect(crit(judgeCompany(cs[4]!, ctx), "salary").industryTopPercent).toBe(20);
  });
  it("未知の業種・値 null は null", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    expect(crit(judgeCompany(makeCompany({ industry: "ZZ", averageAnnualSalaryYen: 5e6 }), ctx), "salary").industryTopPercent).toBeNull();
    expect(crit(judgeCompany(makeCompany({ industry: "A" }), ctx), "salary").industryTopPercent).toBeNull();
  });
  it("安定・法令違反の業種内順位は null", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    const j = judgeCompany(makeCompany({ industry: "A", netIncomeHistory: [1, 1, 1] }), ctx);
    expect(crit(j, "stability").industryTopPercent).toBeNull();
    expect(crit(j, "violation").industryTopPercent).toBeNull();
  });
  it("score = passedCount*1000 + 順位の良さの平均", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    const c = makeCompany({
      industry: "A",
      averageAnnualSalaryYen: 8_500_000, // 上位10% → 良さ90
      averageTenureYears: 10, // 上位10% → 90
      overtimeHoursPerMonth: 5, // 10%
      paidLeaveRate: 100, // 10% → holiday 10% → 90
      employees: 500,
      averageAge: 40,
      netIncomeHistory: [1, 1, 1],
    });
    const j = judgeCompany(c, ctx);
    expect(j.verdict).toBe("ok");
    expect(j.score).toBeCloseTo(5000 + 90);
  });
  it("順位が一つもなければ良さ平均は 0", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    const j = judgeCompany(makeCompany({ industry: "ZZ" }), ctx);
    expect(j.score).toBe(j.passedCount * 1000);
  });
  it("caution は 100000 引く", () => {
    const ctx = createJudgeContext(industryA(), DEFAULT_SETTINGS);
    const j = judgeCompany(makeCompany({ industry: "ZZ", goingConcernNote: true }), ctx);
    expect(j.verdict).toBe("caution");
    expect(j.score).toBe(j.passedCount * 1000 - 100000);
  });
});

describe("業種内順位（二分探索）が全探索と一致する", () => {
  it("重複値・境界を含むランダムデータで同一", () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const cs: Company[] = Array.from({ length: 60 }, (_, i) =>
      makeCompany({
        edinetCode: `R${i}`,
        industry: i % 3 === 0 ? "X" : "Y",
        averageAnnualSalaryYen: rnd() < 0.1 ? null : Math.floor(rnd() * 6) * 1_000_000,
        averageTenureYears: Math.floor(rnd() * 5),
        overtimeHoursPerMonth: rnd() < 0.2 ? null : Math.floor(rnd() * 5) * 10,
        paidLeaveRate: rnd() < 0.5 ? null : Math.floor(rnd() * 5) * 20,
      }),
    );
    const ctx = createJudgeContext(cs, DEFAULT_SETTINGS);
    const ref = (c: Company, pick: (x: Company) => number | null, lower: boolean): number | null => {
      const v = pick(c);
      if (v === null) return null;
      const vals = cs.filter((x) => x.industry === c.industry).map(pick).filter((x): x is number => x !== null);
      if (vals.length < 5) return null;
      const better = vals.filter((x) => (lower ? x < v : x > v)).length;
      return Math.min(100, ((better + 1) / vals.length) * 100);
    };
    for (const c of cs) {
      const j = judgeCompany(c, ctx);
      const r = ref(c, (x) => x.averageAnnualSalaryYen, false);
      expect(crit(j, "salary").industryTopPercent).toBe(r === null ? null : Math.round(r));
      const r2 = ref(c, (x) => x.averageTenureYears, false);
      expect(crit(j, "tenure").industryTopPercent).toBe(r2 === null ? null : Math.round(r2));
      const ot = ref(c, (x) => x.overtimeHoursPerMonth, true);
      const pl = ref(c, (x) => x.paidLeaveRate, false);
      const tops = [ot, pl].filter((x): x is number => x !== null);
      const h = tops.length ? tops.reduce((a, b) => a + b, 0) / tops.length : null;
      expect(crit(j, "holiday").industryTopPercent).toBe(h === null ? null : Math.round(h));
    }
  });
  it("totalCount は criteria.length", () => {
    const j = judgeCompany(makeCompany(), createJudgeContext([], DEFAULT_SETTINGS));
    expect(j.totalCount).toBe(j.criteria.length);
    expect(j.totalCount).toBe(5);
  });
});
