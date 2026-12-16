import { describe, expect, it } from "vitest";
import { checkCompanyCount, checkCoverage } from "./guard";

describe("checkCompanyCount", () => {
  it("前回データがなければ常に OK", () => {
    expect(checkCompanyCount(null, 10).ok).toBe(true);
  });
  it("前回の80%以上なら OK（ちょうど80%も OK）", () => {
    expect(checkCompanyCount(100, 80).ok).toBe(true);
    expect(checkCompanyCount(100, 120).ok).toBe(true);
  });
  it("80%未満なら NG で理由を返す", () => {
    const r = checkCompanyCount(100, 79);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/79/);
  });
  it("0社は前回が0でも NG", () => {
    expect(checkCompanyCount(null, 0).ok).toBe(false);
  });
});

describe("checkCoverage", () => {
  it("有報から値が取れた会社が半分未満なら NG（API障害の取りこぼし検知）", () => {
    expect(checkCoverage(100, 49).ok).toBe(false);
    expect(checkCoverage(100, 50).ok).toBe(true);
  });
});

describe("checkCompanyCount（境界値・追加）", () => {
  it("80%ちょうど未満（79.99社相当）は NG、ちょうど80%は OK", () => {
    expect(checkCompanyCount(1000, 800).ok).toBe(true);
    expect(checkCompanyCount(1000, 799).ok).toBe(false);
  });
  it("前回があっても0社は NG で理由は「0」", () => {
    const r = checkCompanyCount(100, 0);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/0/);
  });
  it("負数は NG", () => {
    expect(checkCompanyCount(null, -1).ok).toBe(false);
  });
  it("前回が0社でも新規が1社以上なら OK", () => {
    expect(checkCompanyCount(0, 1).ok).toBe(true);
  });
  it("前回1社・今回1社は OK", () => {
    expect(checkCompanyCount(1, 1).ok).toBe(true);
  });
  it("OK のとき reason は付かない", () => {
    expect(checkCompanyCount(100, 100).reason).toBeUndefined();
  });
});

describe("checkCoverage（境界値・追加）", () => {
  it("0社は OK（割合を判定しない）", () => {
    expect(checkCoverage(0, 0).ok).toBe(true);
  });
  it("全社取れていれば OK", () => {
    expect(checkCoverage(10, 10).ok).toBe(true);
  });
  it("奇数社の半分未満（3社中1社）は NG で件数が理由に入る", () => {
    const r = checkCoverage(3, 1);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/1\/3/);
  });
  it("奇数社で半分以上（3社中2社）は OK", () => {
    expect(checkCoverage(3, 2).ok).toBe(true);
  });
  it("1社中0社は NG", () => {
    expect(checkCoverage(1, 0).ok).toBe(false);
  });
});

import { MIN_COMPANY_RATIO, MIN_COVERAGE_RATIO, MIN_PREVIOUS_RATIO, checkAgainstPrevious, summarizeDataset, type DatasetSummary } from "./guard";

describe("安全装置の閾値", () => {
  it("80%/50%/70% を名前付き定数で持つ", () => {
    expect(MIN_COMPANY_RATIO).toBe(0.8);
    expect(MIN_COVERAGE_RATIO).toBe(0.5);
    expect(MIN_PREVIOUS_RATIO).toBe(0.7);
  });
});

describe("summarizeDataset", () => {
  it("会社数・EDINET の値がある会社数・男性育休取得率 非 null の会社数・公表事案の総数を数える", () => {
    const co = (o: Record<string, unknown>) => ({ sources: {}, maleParentalLeaveRate: null, violations: [], ...o });
    const s = summarizeDataset({
      companies: [
        co({ sources: { edinet: { docId: "S", periodEnd: "2026-03-31" } }, maleParentalLeaveRate: 0, violations: [{}, {}] }),
        co({ maleParentalLeaveRate: 10 }),
        co({}),
      ],
    } as never);
    expect(s).toEqual({ companies: 3, withEdinet: 1, withParentalLeave: 2, violations: 2 });
  });
});

describe("checkAgainstPrevious", () => {
  const prev: DatasetSummary = { companies: 100, withEdinet: 90, withParentalLeave: 50, violations: 200 };
  const next = (o: Partial<DatasetSummary> = {}): DatasetSummary => ({ ...prev, ...o });
  it("前回データがなければ会社数チェックのみ", () => {
    expect(checkAgainstPrevious(null, { companies: 10, withEdinet: 10, withParentalLeave: 0, violations: 0 }).ok).toBe(true);
    expect(checkAgainstPrevious(null, { companies: 0, withEdinet: 0, withParentalLeave: 0, violations: 0 }).ok).toBe(false);
  });
  it("変わらなければ OK、ちょうど70%も OK", () => {
    expect(checkAgainstPrevious(prev, next()).ok).toBe(true);
    expect(checkAgainstPrevious(prev, next({ withEdinet: 63, withParentalLeave: 35, violations: 140 })).ok).toBe(true);
  });
  it("会社数が80%未満なら NG", () => {
    expect(checkAgainstPrevious(prev, next({ companies: 79 })).ok).toBe(false);
  });
  it("EDINET の値がある会社数が70%未満に急減したら NG", () => {
    const r = checkAgainstPrevious(prev, next({ withEdinet: 62 }));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/有価証券報告書/);
  });
  it("男性育休取得率 非 null の会社数が70%未満に急減したら NG", () => {
    const r = checkAgainstPrevious(prev, next({ withParentalLeave: 34 }));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/育休/);
  });
  it("公表事案の総数が70%未満に急減したら NG", () => {
    const r = checkAgainstPrevious(prev, next({ violations: 139 }));
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/公表事案/);
  });
  it("前回が0件の項目は比較しない", () => {
    expect(checkAgainstPrevious({ ...prev, withParentalLeave: 0, violations: 0 }, next({ withParentalLeave: 0, violations: 0 })).ok).toBe(true);
  });
  it("カバレッジ（50%未満）も見る", () => {
    expect(checkAgainstPrevious(null, { companies: 100, withEdinet: 49, withParentalLeave: 0, violations: 0 }).ok).toBe(false);
  });
});
