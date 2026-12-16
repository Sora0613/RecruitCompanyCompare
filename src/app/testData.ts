import { makeCompany } from "../core/test-helpers";
import type { Company, Dataset } from "../core/types";

const base = (i: number, o: Partial<Company>): Company =>
  makeCompany({
    edinetCode: `T0000${i}`,
    secCode: `100${i}`,
    prefecture: "東京都",
    employees: 1000,
    averageAge: 40,
    averageTenureYears: 10,
    netIncomeHistory: [100, 100, 100],
    goingConcernNote: false,
    overtimeHoursPerMonth: 10,
    paidLeaveRate: 70,
    sources: { edinet: { docId: "D", periodEnd: "2026-03-31" }, gbiz: { fetchedAt: "2026-12-01" } },
    ...o,
  });

/** 画面テスト用の小さなデータ（同業種6社） */
export function makeDataset(isMock = true): Dataset {
  const sal = [4000000, 5000000, 5800000, 7000000, 8000000, 9000000];
  const companies: Company[] = sal.map((s, i) =>
    base(i + 1, {
      name: ["アルファ", "ベータ", "ガンマ", "デルタ", "イプシロン", "ゼータ"][i]! + "株式会社",
      nameKana: ["アルファ", "ベータ", "ガンマ", "デルタ", "イプシロン", "ゼータ"][i]!,
      averageAnnualSalaryYen: s,
      prefecture: i === 5 ? "大阪府" : "東京都",
    }),
  );
  // ゼータ: 公表事案あり
  companies[5] = {
    ...companies[5]!,
    violations: [
      { publishedDate: "2026-10-15", bureau: "大阪労働局", law: "労働基準法第32条", summary: "違法な時間外労働" },
    ],
  };
  // 別業種・別県の会社
  companies.push(
    base(7, {
      name: "ヒツジ銀行株式会社",
      nameKana: "ヒツジギンコウ",
      industry: "銀行業",
      prefecture: "北海道",
      averageAnnualSalaryYen: 4500000,
    }),
  );
  return {
    generatedAt: "2026-12-16T00:00:00+09:00",
    mhlwAsOf: "2026-11-30",
    isMock,
    companies,
  };
}
