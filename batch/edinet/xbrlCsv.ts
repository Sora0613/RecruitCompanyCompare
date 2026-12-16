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
  // 「○年○か月」の月の部分（タクソノミ 1e_ElementList で要素名を確認）
  ageMonths: "AverageAgeMonthsInformationAboutReportingCompanyInformationAboutEmployees",
  tenure: "AverageLengthOfServiceYearsInformationAboutReportingCompanyInformationAboutEmployees",
  tenureMonths: "AverageLengthOfServiceMonthsInformationAboutReportingCompanyInformationAboutEmployees",
  salary: "AverageAnnualSalaryInformationAboutReportingCompanyInformationAboutEmployees",
};

/** 継続企業の前提に関する注記（財務諸表の注記。連結・個別）。注記がある会社だけが出力する要素 */
const GC_NOTE_ELEMENTS = [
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

/** 年 + 月/12。月の要素がなければ年のみ（丸めない）。年が取れなければ null */
function yearsWithMonths(facts: Facts, yearsEl: string, monthsEl: string, contexts: string[]): number | null {
  const years = num(facts, yearsEl, contexts);
  if (years === null) return null;
  const months = num(facts, monthsEl, contexts);
  return months === null ? years : years + months / 12;
}

/** タグと空白を除いて中身があるか */
/** 注記本文が「該当事項はありません」等だけのとき（＝注記なし）にマッチする */
const NO_NOTE_TEXT = /^該当事項(は)?(ありません|ございません|なし)[。．.]?$/;

function hasContent(text: string): boolean {
  const body = text.replace(/<[^>]*>/g, "").replace(/[\s\u3000]+/g, "");
  return body !== "" && !NO_NOTE_TEXT.test(body);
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
  const averageAge = yearsWithMonths(facts, EL.age, EL.ageMonths, [instant + NON_CONSOL, instant]);
  const averageTenureYears = yearsWithMonths(facts, EL.tenure, EL.tenureMonths, [instant + NON_CONSOL, instant]);
  const averageAnnualSalaryYen = num(facts, EL.salary, [instant + NON_CONSOL, instant]);

  const gotAnything =
    [employees, averageAge, averageTenureYears, averageAnnualSalaryYen].some((v) => v !== null) ||
    netIncomeHistory.some((v) => v !== null);

  // 有報が読めている（主要項目が取れた）ときだけ判定する。
  // 継続企業の前提に関する注記が存在し中身があれば true、要素がなければ false（注記なし）。
  // 事業等のリスク欄のテキストは誤検出が多いので使わない。
  let goingConcernNote: boolean | null = null;
  if (gotAnything) {
    goingConcernNote = GC_NOTE_ELEMENTS.some((e) => {
      const m = facts.get(e);
      return m !== undefined && [...m.values()].some(hasContent);
    });
  }

  return { employees, averageAge, averageTenureYears, averageAnnualSalaryYen, netIncomeHistory, goingConcernNote };
}
