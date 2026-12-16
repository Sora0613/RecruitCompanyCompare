// EDINET API 書類取得 type=5（CSV）の中身から必要な値を取り出す。
//
// 形式（公式「書類閲覧操作ガイド」ESE140133 で確認）：
//  - タブ区切り・UTF-16LE・CRLF・各項目を " で囲む
//  - 見出し：要素ID / 項目名 / コンテキストID / 相対年度 / 連結・個別 / 期間・時点 / ユニットID / 単位 / 値
// 要素名・コンテキストID は金融庁「2026年版 EDINETタクソノミ」サンプルインスタンス
// （有価証券報告書 jpcrp030000-asr）で確認。
// 未確認: 実際の type=5 CSV で「コンテキストID」列がインスタンスの contextRef と同じ表記かどうか
//         （ガイドは「XBRLファイル内の各項目の相対期間又は時点」と説明）。
import { parseDelimited } from "../csv";

export interface EdinetFacts {
  employees: number | null;
  averageAge: number | null;
  averageTenureYears: number | null;
  averageAnnualSalaryYen: number | null;
  /** 古い→新しい順で5期 */
  netIncomeHistory: (number | null)[];
  goingConcernNote: boolean | null;
}

export function decodeUtf16Csv(bytes: Uint8Array): string {
  let start = 0;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) start = 2;
  return new TextDecoder("utf-16le").decode(bytes.subarray(start));
}

const NON_CONSOL = "_NonConsolidatedMember";
const PERIODS = ["Prior4Year", "Prior3Year", "Prior2Year", "Prior1Year", "CurrentYear"] as const;

/** 連結の当期純利益（親会社株主に帰属）。会計基準ごとに要素名が異なる */
const CONSOLIDATED_NET_INCOME = [
  "ProfitLossAttributableToOwnersOfParentSummaryOfBusinessResults",
  "ProfitLossAttributableToOwnersOfParentIFRSSummaryOfBusinessResults",
  "ProfitLossAttributableToOwnersOfParentJMISSummaryOfBusinessResults",
  "NetIncomeLossAttributableToOwnersOfParentUSGAAPSummaryOfBusinessResults",
];
const SINGLE_NET_INCOME = "NetIncomeLossSummaryOfBusinessResults";

const EL = {
  employees: "NumberOfEmployees",
  age: "AverageAgeYearsInformationAboutReportingCompanyInformationAboutEmployees",
  tenure: "AverageLengthOfServiceYearsInformationAboutReportingCompanyInformationAboutEmployees",
  salary: "AverageAnnualSalaryInformationAboutReportingCompanyInformationAboutEmployees",
};

const GC_TEXT_ELEMENTS = [
  "MaterialMattersRelatingToGoingConcernEtcBusinessRisksTextBlock",
  "NotesUncertaintiesOfEntitysAbilityToContinueAsGoingConcernConsolidatedFinancialStatementsTextBlock",
  "NotesUncertaintiesOfEntitysAbilityToContinueAsGoingConcernFinancialStatementsTextBlock",
];

type Facts = Map<string, Map<string, string>>; // 要素のローカル名 → コンテキストID → 値

function parseNumber(v: string | undefined): number | null {
  if (v === undefined) return null;
  const s = v.trim().replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

function num(facts: Facts, element: string, contexts: string[]): number | null {
  const m = facts.get(element);
  if (!m) return null;
  for (const c of contexts) {
    const n = parseNumber(m.get(c));
    if (n !== null) return n;
  }
  return null;
}

// 未確認: 「継続企業の前提に関する注記」の実データでの書き方。
// 重要な疑義の記載があり、かつ「事象又は状況は存在しない」といった否定文でないときだけ true とする。
const NEGATION = /存在(して(い|お)?り?ません|していない|しません|しない|いない|しておらず|せず)/;
function indicatesGoingConcern(text: string): boolean {
  const plain = text.replace(/<[^>]*>/g, "").replace(/\s+/g, "");
  if (!plain.includes("重要な疑義")) return false;
  return !NEGATION.test(plain);
}

export function extractFacts(csvText: string): EdinetFacts {
  const rows = parseDelimited(csvText, "\t");
  const header = rows[0] ?? [];
  const iId = header.indexOf("要素ID");
  const iCtx = header.indexOf("コンテキストID");
  const iVal = header.indexOf("値");
  if (iId < 0 || iCtx < 0 || iVal < 0) {
    throw new Error("XBRL変換CSVの見出し（要素ID/コンテキストID/値）が見つかりません");
  }

  const facts: Facts = new Map();
  for (const r of rows.slice(1)) {
    const id = r[iId] ?? "";
    const local = id.includes(":") ? id.slice(id.indexOf(":") + 1) : id;
    let m = facts.get(local);
    if (!m) facts.set(local, (m = new Map()));
    const ctx = r[iCtx] ?? "";
    if (!m.has(ctx)) m.set(ctx, r[iVal] ?? "");
  }

  // 純利益の推移
  const consolidatedFound = CONSOLIDATED_NET_INCOME.some((e) => {
    const m = facts.get(e);
    return m !== undefined && PERIODS.some((p) => parseNumber(m.get(`${p}Duration`)) !== null);
  });
  const netIncomeHistory = PERIODS.map((p) => {
    const ctx = `${p}Duration`;
    if (consolidatedFound) {
      for (const e of CONSOLIDATED_NET_INCOME) {
        const n = num(facts, e, [ctx]);
        if (n !== null) return n;
      }
      return null;
    }
    return num(facts, SINGLE_NET_INCOME, [ctx, `${ctx}${NON_CONSOL}`]);
  });

  // 提出会社の従業員の状況。連結を作成する会社は NonConsolidatedMember が提出会社単体
  const instant = "CurrentYearInstant";
  const reportingCtx = consolidatedFound ? [instant + NON_CONSOL] : [instant + NON_CONSOL, instant];
  const employees = num(facts, EL.employees, reportingCtx);
  const averageAge = num(facts, EL.age, [instant + NON_CONSOL, instant]);
  const averageTenureYears = num(facts, EL.tenure, [instant + NON_CONSOL, instant]);
  const averageAnnualSalaryYen = num(facts, EL.salary, [instant + NON_CONSOL, instant]);

  const gotAnything =
    [employees, averageAge, averageTenureYears, averageAnnualSalaryYen].some((v) => v !== null) ||
    netIncomeHistory.some((v) => v !== null);

  let goingConcernNote: boolean | null = null;
  if (gotAnything) {
    goingConcernNote = GC_TEXT_ELEMENTS.some((e) => {
      const m = facts.get(e);
      return m !== undefined && [...m.values()].some(indicatesGoingConcern);
    });
  }

  return { employees, averageAge, averageTenureYears, averageAnnualSalaryYen, netIncomeHistory, goingConcernNote };
}
