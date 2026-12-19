import type { Company } from "./types";

/** テスト用の会社データ生成（すべて null / 空の最小形に上書き指定する） */
export function makeCompany(overrides: Partial<Company> = {}): Company {
  return {
    edinetCode: "E00000",
    secCode: null,
    corporateNumber: null,
    name: "テスト商事株式会社",
    nameKana: null,
    industry: "電気機器",
    prefecture: null,
    employees: null,
    consolidatedEmployees: null,
    averageAge: null,
    averageTenureYears: null,
    averageAnnualSalaryYen: null,
    netIncomeHistory: [],
    goingConcernNote: null,
    maleParentalLeaveRate: null,
    violations: [],
    sources: {},
    ...overrides,
  };
}
