// 各ソースを結合して Dataset を作る純粋関数（I/O なし）。
import type { Company, Dataset } from "../src/core/types";
import type { CodeListEntry } from "./edinet/codelist";
import type { EdinetDocType } from "./edinet/api";
import type { EdinetFacts } from "./edinet/xbrlCsv";
import type { GbizResult } from "./gbiz";
import { matchViolations } from "./mhlw/match";
import type { MhlwCase } from "./mhlw/parse";
import { jstDateString, toJstIso } from "./time";

export interface BuildInput {
  codelist: CodeListEntry[];
  /** edinetCode → 有報から取った値（取れなかった会社はキーなし） */
  edinet: Map<string, { docId: string; periodEnd: string | null; docType?: EdinetDocType; facts: EdinetFacts }>;
  /** edinetCode → gBizINFO の結果（取得に成功した会社のみ） */
  gbiz: Map<string, GbizResult>;
  mhlw: { asOf: string | null; cases: MhlwCase[] } | null;
  now: Date;
}

export function buildDataset(input: BuildInput): Dataset {
  const fetchedAt = jstDateString(input.now);

  const prefectures = new Map<string, string | null>();
  for (const e of input.codelist) {
    prefectures.set(e.edinetCode, e.prefecture ?? input.gbiz.get(e.edinetCode)?.prefecture ?? null);
  }

  const violations = input.mhlw
    ? matchViolations(
        input.mhlw.cases,
        input.codelist.map((e) => ({ edinetCode: e.edinetCode, name: e.name, prefecture: prefectures.get(e.edinetCode) ?? null })),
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
      consolidatedEmployees: f?.consolidatedEmployees ?? null,
      averageAge: f?.averageAge ?? null,
      averageTenureYears: f?.averageTenureYears ?? null,
      averageAnnualSalaryYen: f?.averageAnnualSalaryYen ?? null,
      netIncomeHistory: f?.netIncomeHistory ?? [],
      goingConcernNote: f?.goingConcernNote ?? null,
      maleParentalLeaveRate: f?.maleParentalLeaveRate ?? null,
      violations: violations.get(e.edinetCode) ?? [],
      sources: {
        ...(ed && ed.periodEnd ? { edinet: { docId: ed.docId, periodEnd: ed.periodEnd, ...(ed.docType ? { docType: ed.docType } : {}) } } : {}),
        ...(gb ? { gbiz: { fetchedAt } } : {}),
      },
    };
  });

  companies.sort((a, b) => (a.secCode ?? "~").localeCompare(b.secCode ?? "~") || a.edinetCode.localeCompare(b.edinetCode));

  return {
    generatedAt: toJstIso(input.now),
    mhlwAsOf: input.mhlw?.asOf ?? null,
    isMock: false,
    companies,
  };
}
