// EDINET API 書類取得 type=5（CSV）の中身から必要な値を取り出す。
//
// 形式（公式「書類閲覧操作ガイド」ESE140133 で確認）：
//  - タブ区切り・UTF-16LE・CRLF・各項目を " で囲む
//  - 見出し：要素ID / 項目名 / コンテキストID / 相対年度 / 連結・個別 / 期間・時点 / ユニットID / 単位 / 値
// 要素名・コンテキストID は金融庁「2026年版 EDINETタクソノミ」サンプルインスタンス
// （有価証券報告書 jpcrp030000-asr）で確認。
// 男性育休取得率: 要素名は 1e_ElementList.xlsx、単位（比率 0.888 = 88.8%、num:percentItemType・unitRef=pure）は
//   サンプルインスタンス jpcrp030000-asr-001_X99001-000_2026-03-31_01_2026-06-12.xbrl で確認。
// 未確認: 実際の type=5 CSV で「コンテキストID」列がインスタンスの contextRef と同じ表記かどうか
//         （ガイドは「XBRLファイル内の各項目の相対期間又は時点」と説明）。
import { parseDelimited } from "../csv";

export interface EdinetFacts {
  /** 従業員数（提出会社単体） */
  employees: number | null;
  /** 従業員数（連結）。連結の値がなければ null */
  consolidatedEmployees: number | null;
  /** 男性労働者の育児休業取得率（0〜100の%、提出会社の指標）。開示がなければ null */
  maleParentalLeaveRate: number | null;
  averageAge: number | null;
  averageTenureYears: number | null;
  averageAnnualSalaryYen: number | null;
  /** 古い→新しい順で5期 */
  netIncomeHistory: (number | null)[];
  goingConcernNote: boolean | null;
}

/** 抽出元の書類。届出書は最新期が Prior1Year（Current が無い）。サンプルインスタンス jpcrp020000-srs で確認 */
export type FactsDocType = "annualReport" | "registrationStatement";

export function decodeUtf16Csv(bytes: Uint8Array): string {
  let start = 0;
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) start = 2;
  return new TextDecoder("utf-16le").decode(bytes.subarray(start));
}

const NON_CONSOL = "_NonConsolidatedMember";
const PERIODS_BY_DOC = {
  annualReport: ["Prior4Year", "Prior3Year", "Prior2Year", "Prior1Year", "CurrentYear"],
  registrationStatement: ["Prior5Year", "Prior4Year", "Prior3Year", "Prior2Year", "Prior1Year"],
} as const;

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

// 男性労働者の育児休業取得率（提出会社の指標）。要素名 = 労働者区分 + 算出方法 + 末尾。
// 優先順位: 労働者区分（全労働者 > 正規雇用）を先に見て、その中で算出方法（女性活躍推進法 > 育介法71条の6第1号 > 同第2号）の順に最初に値があるものを採る。
// 非正規雇用・連結子会社の指標は使わない。
const LEAVE_WORKERS = ["AllEmployees", "RegularEmployees"];
const LEAVE_METHODS = [
  "CalculatedBasedOnProvisionsOfActOnPromotionOfWomensActiveEngagementInProfessionalLife",
  "CalculatedBasedOnProvisionsOfArticle714Item1OfOrdinanceForEnforcementOfActOnChildcareLeaveCaregiverLeaveAndOtherMeasuresForTheWelfareOfWorkersCaringForChildrenOrOtherFamilyMembers",
  "CalculatedBasedOnProvisionsOfArticle714Item2OfOrdinanceForEnforcementOfActOnChildcareLeaveCaregiverLeaveAndOtherMeasuresForTheWelfareOfWorkersCaringForChildrenOrOtherFamilyMembers",
];
const LEAVE_TAIL = "RatioOfMaleEmployeesTakingChildcareLeaveMetricsOfReportingCompany";
/** 拡張要素の表記ゆれ（"WomenS"）を標準の表記に直す */
const normalizeLeaveName = (name: string) => name.replace("WomenSActive", "WomensActive");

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

/** 平均年間給与として採用する範囲（円）。範囲外は単位誤り等とみなして null */
export const SALARY_MIN_YEN = 1_000_000;
export const SALARY_MAX_YEN = 50_000_000;
/** 男性育休取得率として採用する範囲（%）。制度上100%超もありうるので上限は緩め */
export const LEAVE_RATE_MIN_PERCENT = 0;
export const LEAVE_RATE_MAX_PERCENT = 500;

function inRange(v: number | null, min: number, max: number): number | null {
  return v !== null && v >= min && v <= max ? v : null;
}

const HEADING = /^(\([^()]*\)|（[^（）]*）|【[^【】]*】|\[[^\[\]]*\])/;
const NEGATION = /存在しておりません|存在しません|ありません|認められません|生じておりません|該当しません/;

/**
 * 注記 TextBlock が「継続企業の前提に重要な疑義がある」旨を述べているか。
 * 誤って不利な表示をしないため、判断できない文面は false。
 */
function hasGoingConcernDoubt(text: string): boolean {
  let body = text.replace(/<[^>]*>/g, "").normalize("NFKC").replace(/\s+/g, "");
  for (let m = HEADING.exec(body); m; m = HEADING.exec(body)) body = body.slice(m[0].length);
  if (body === "" || body.startsWith("該当事項")) return false;
  if (!/重要な疑義|重要な不確実性/.test(body)) return false;
  return body
    .split("。")
    .filter((sentence) => /重要な疑義|重要な不確実性/.test(sentence))
    .every((sentence) => !NEGATION.test(sentence));
}

export function extractFacts(csvText: string, docType: FactsDocType = "annualReport"): EdinetFacts {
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

  // 届出書は、直近の通期が CurrentYear の書類と Prior1Year の書類がある。CurrentYear の値があればそれを最新期にする
  const hasCurrentYear = [EL.employees, SINGLE_NET_INCOME, ...CONSOLIDATED_NET_INCOME].some((e) =>
    [...(facts.get(e) ?? [])].some(([ctx, v]) => ctx.startsWith("CurrentYear") && parseNumber(v) !== null),
  );
  const periodDoc: FactsDocType = docType === "registrationStatement" && hasCurrentYear ? "annualReport" : docType;
  const PERIODS = PERIODS_BY_DOC[periodDoc];
  const latest = periodDoc === "annualReport" ? "CurrentYear" : "Prior1Year";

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
  const instant = `${latest}Instant`;
  const reportingCtx = consolidatedFound ? [instant + NON_CONSOL] : [instant + NON_CONSOL, instant];
  const employees = num(facts, EL.employees, reportingCtx);
  // 届出書の「従業員の状況」は最近日（RecentDate）時点で書かれることがある
  const staffCtx = [...(docType === "registrationStatement" ? ["RecentDateInstant" + NON_CONSOL, "RecentDateInstant"] : []), instant + NON_CONSOL, instant];
  const averageAge = yearsWithMonths(facts, EL.age, EL.ageMonths, staffCtx);
  const averageTenureYears = yearsWithMonths(facts, EL.tenure, EL.tenureMonths, staffCtx);
  const averageAnnualSalaryYen = inRange(num(facts, EL.salary, staffCtx), SALARY_MIN_YEN, SALARY_MAX_YEN);

  // 連結従業員数：単体（NonConsolidatedMember）と連結（メンバーなし）が両方ある場合のみ、メンバーなしを連結とみなす
  const consolidatedEmployees = num(facts, EL.employees, [instant + NON_CONSOL]) !== null ? num(facts, EL.employees, [instant]) : null;

  // 男性育休取得率（標準要素が無いとき、提出会社独自の拡張要素へフォールバック）:
  // 全労働者 → 正規雇用 の順（算出方法の優先順は標準と同じ、算出方法なしの名前は最後）。
  // 職種別・雇用区分別・連結子会社の指標は代表値が決められないので使わない。
  const leaveExtension = (): number | null => {
    const byNormalized = new Map<string, string>();
    for (const k of facts.keys()) if (k.endsWith(LEAVE_TAIL)) byNormalized.set(normalizeLeaveName(k), k);
    for (const who of LEAVE_WORKERS) {
      for (const method of [...LEAVE_METHODS, ""]) {
        const orig = byNormalized.get(who + method + LEAVE_TAIL);
        if (orig === undefined) continue;
        const ratio = num(facts, orig, [instant + NON_CONSOL, instant]);
        if (ratio !== null) return ratio;
      }
    }
    return null;
  };

  // 男性育休取得率: XBRL の値は比率（0.888）なので 100 倍して%にする（浮動小数誤差は丸める。100%超も切らないが、範囲外の外れ値は null）
  let maleParentalLeaveRate: number | null = null;
  leave: for (const who of LEAVE_WORKERS) {
    for (const method of LEAVE_METHODS) {
      const ratio = num(facts, who + method + LEAVE_TAIL, [instant + NON_CONSOL, instant]);
      if (ratio !== null) {
        maleParentalLeaveRate = inRange(Math.round(ratio * 100 * 1e6) / 1e6, LEAVE_RATE_MIN_PERCENT, LEAVE_RATE_MAX_PERCENT);
        break leave;
      }
    }
  }

  if (maleParentalLeaveRate === null) {
    const ratio = leaveExtension();
    if (ratio !== null) maleParentalLeaveRate = inRange(Math.round(ratio * 100 * 1e6) / 1e6, LEAVE_RATE_MIN_PERCENT, LEAVE_RATE_MAX_PERCENT);
  }

  const gotAnything =
    [employees, averageAge, averageTenureYears, averageAnnualSalaryYen].some((v) => v !== null) ||
    netIncomeHistory.some((v) => v !== null);

  // 有報が読めている（主要項目が取れた）ときだけ判定する。
  // 継続企業の前提に関する注記が存在し中身があれば true、要素がなければ false（注記なし）。
  // 事業等のリスク欄のテキストは誤検出が多いので使わない。
  let goingConcernNote: boolean | null = null;
  // 届出書は注記の構成が有報と異なる可能性を確認できていないので判定しない（null）。
  if (gotAnything && docType === "annualReport") {
    goingConcernNote = GC_NOTE_ELEMENTS.some((e) => {
      const m = facts.get(e);
      return m !== undefined && [...m.values()].some(hasGoingConcernDoubt);
    });
  }

  return { employees, consolidatedEmployees, maleParentalLeaveRate, averageAge, averageTenureYears, averageAnnualSalaryYen, netIncomeHistory, goingConcernNote };
}
