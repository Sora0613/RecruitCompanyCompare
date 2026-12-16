import { describe, expect, it } from "vitest";
import { buildDataset, type BuildInput } from "./build";
import type { CodeListEntry } from "./edinet/codelist";

const entry = (o: Partial<CodeListEntry>): CodeListEntry => ({
  edinetCode: "E1",
  secCode: "1234",
  corporateNumber: "1234567890123",
  name: "株式会社テスト商事",
  nameKana: "テストショウジ",
  industry: "卸売業",
  address: "千代田区丸の内1-1",
  prefecture: null,
  ...o,
});

const facts = {
  employees: 500,
  consolidatedEmployees: 12_000,
  maleParentalLeaveRate: 65.5,
  averageAge: 40.1,
  averageTenureYears: 12.3,
  averageAnnualSalaryYen: 7_000_000,
  netIncomeHistory: [1, 2, -3, 4, 5] as (number | null)[],
  goingConcernNote: false,
};

const base = (o: Partial<BuildInput> = {}): BuildInput => ({
  codelist: [entry({})],
  edinet: new Map([["E1", { docId: "S100", periodEnd: "2026-03-31", facts }]]),
  gbiz: new Map([["E1", { prefecture: "東京都" }]]),
  mhlw: {
    asOf: "2026-11-30",
    cases: [{ bureau: "東京労働局", name: "（株）テスト商事", location: "東京都千代田区", publishedDate: "2026-05-01", law: "労基法32", summary: "違反" }],
  },
  now: new Date("2026-12-16T03:00:00Z"),
  ...o,
});

describe("buildDataset", () => {
  it("各ソースを結合して Company を作る", () => {
    const d = buildDataset(base());
    expect(d.isMock).toBe(false);
    expect(d.generatedAt).toBe("2026-12-16T12:00:00+09:00");
    expect(d.mhlwAsOf).toBe("2026-11-30");
    expect(d.companies).toHaveLength(1);
    expect(d.companies[0]).toEqual({
      edinetCode: "E1",
      secCode: "1234",
      corporateNumber: "1234567890123",
      name: "株式会社テスト商事",
      nameKana: "テストショウジ",
      industry: "卸売業",
      prefecture: "東京都",
      employees: 500,
      consolidatedEmployees: 12_000,
      maleParentalLeaveRate: 65.5,
      averageAge: 40.1,
      averageTenureYears: 12.3,
      averageAnnualSalaryYen: 7_000_000,
      netIncomeHistory: [1, 2, -3, 4, 5],
      goingConcernNote: false,
      violations: [{ publishedDate: "2026-05-01", bureau: "東京労働局", law: "労基法32", summary: "違反", location: "東京都千代田区" }],
      sources: { edinet: { docId: "S100", periodEnd: "2026-03-31" }, gbiz: { fetchedAt: "2026-12-16" } },
    });
  });

  it("コードリストの都道府県を gBizINFO より優先する", () => {
    const d = buildDataset(base({ codelist: [entry({ prefecture: "神奈川県" })] }));
    expect(d.companies[0]!.prefecture).toBe("神奈川県");
  });

  it("EDINET も gBizINFO も取れない会社は値が null / 空（0 で埋めない）", () => {
    const d = buildDataset(base({ edinet: new Map(), gbiz: new Map(), mhlw: null }));
    const c = d.companies[0]!;
    expect(c).toMatchObject({
      prefecture: null,
      employees: null,
      consolidatedEmployees: null,
      maleParentalLeaveRate: null,
      averageAge: null,
      averageTenureYears: null,
      averageAnnualSalaryYen: null,
      netIncomeHistory: [],
      goingConcernNote: null,
      violations: [],
      sources: {},
    });
    expect(d.mhlwAsOf).toBeNull();
  });

  it("gBizINFO で都道府県が取れなくても取得日は記録する（取得には成功している）", () => {
    const d = buildDataset(base({ gbiz: new Map([["E1", { prefecture: null }]]) }));
    expect(d.companies[0]!.sources.gbiz).toEqual({ fetchedAt: "2026-12-16" });
  });

  it("公表事案は本社と同じ都道府県の同名企業にだけ付く", () => {
    const same = buildDataset(base({ gbiz: new Map([["E1", { prefecture: "東京都" }]]) }));
    expect(same.companies[0]!.violations).toHaveLength(1);
    expect(same.companies[0]!.violations[0]!.location).toBe("東京都千代田区");
    const other = buildDataset(base({ gbiz: new Map([["E1", { prefecture: "大阪府" }]]) }));
    expect(other.companies[0]!.violations).toHaveLength(0);
  });

  it("証券コード順に並べる", () => {
    const d = buildDataset(
      base({ codelist: [entry({ edinetCode: "E2", secCode: "9999" }), entry({ edinetCode: "E1", secCode: "1111" })], edinet: new Map(), gbiz: new Map(), mhlw: null }),
    );
    expect(d.companies.map((c) => c.edinetCode)).toEqual(["E1", "E2"]);
  });
});
