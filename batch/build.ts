// 各ソースを結合して Dataset を作る純粋関数（I/O なし）。
import type { Company, Dataset } from "../src/core/types";
import type { CodeListEntry } from "./edinet/codelist";
import type { EdinetFacts } from "./edinet/xbrlCsv";
import type { GbizResult } from "./gbiz";
import { matchViolations } from "./mhlw/match";
import type { MhlwCase } from "./mhlw/parse";

export interface BuildInput {
  codelist: CodeListEntry[];
  /** edinetCode → 有報から取った値（取れなかった会社はキーなし） */
  edinet: Map<string, { docId: string; periodEnd: string | null; facts: EdinetFacts }>;
  /** edinetCode → gBizINFO の結果（取得に成功した会社のみ） */
  gbiz: Map<string, GbizResult>;
  mhlw: { asOf: string | null; cases: MhlwCase[] } | null;
  now: Date;
}

export function buildDataset(input: BuildInput): Dataset {
  const fetchedAt = input.now.toISOString().slice(0, 10);

  const prefectures = new Map<string, string | null>();
  for (const e of input.codelist) {
    prefectures.set(e.edinetCode, e.prefecture ?? input.gbiz.get(e.edinetCode)?.prefecture ?? null);
  }

  const violations = input.mhlw
    ? matchViolations(
        input.mhlw.cases,
        input.codelist.map((e) => ({
          edinetCode: e.edinetCode,
          name: e.name,
          prefecture: prefectures.get(e.edinetCode) ?? null,
          address: e.address,
        })),
      )
    : new Map();

  const companies: Company[] = input.codelist.map((e) => {
    const ed = input.edinet.get(e.edinetCode);
    const gb = input.gbiz.get(e.edinetCode);
    const f = ed?.facts;
    return {
      edinetCode: e.edinetCode,
      secCode: e.secCode,
      corporateNumber: e.corporateNumber,
      name: e.name,
      nameKana: e.nameKana,
      industry: e.industry,
      prefecture: prefectures.get(e.edinetCode) ?? null,
      employees: f?.employees ?? null,
      averageAge: f?.averageAge ?? null,
      averageTenureYears: f?.averageTenureYears ?? null,
      averageAnnualSalaryYen: f?.averageAnnualSalaryYen ?? null,
      netIncomeHistory: f?.netIncomeHistory ?? [],
      goingConcernNote: f?.goingConcernNote ?? null,
      overtimeHoursPerMonth: gb?.overtimeHoursPerMonth ?? null,
      // gBizINFO の職場情報に有給休暇取得率の項目はない（gbiz.ts 参照）
      paidLeaveRate: null,
      violations: violations.get(e.edinetCode) ?? [],
      sources: {
        ...(ed && ed.periodEnd ? { edinet: { docId: ed.docId, periodEnd: ed.periodEnd } } : {}),
        ...(gb ? { gbiz: { fetchedAt } } : {}),
      },
    };
  });

  companies.sort((a, b) => (a.secCode ?? "~").localeCompare(b.secCode ?? "~") || a.edinetCode.localeCompare(b.edinetCode));

  return {
    generatedAt: input.now.toISOString(),
    mhlwAsOf: input.mhlw?.asOf ?? null,
    isMock: false,
    companies,
  };
}
