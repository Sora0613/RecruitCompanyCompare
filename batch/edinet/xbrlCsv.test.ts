import { describe, expect, it } from "vitest";
import { decodeUtf16Csv, extractFacts } from "./xbrlCsv";

const HEADER = ["要素ID", "項目名", "コンテキストID", "相対年度", "連結・個別", "期間・時点", "ユニットID", "単位", "値"];

/** EDINET の CSV 形式（タブ区切り・全項目を " で囲む・CRLF）で行を作る */
function row(id: string, ctx: string, value: string): string[] {
  return [id, "項目", ctx, "", "", "", "", "", value];
}
function toCsv(rows: string[][]): string {
  return [HEADER, ...rows].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join("\t")).join("\r\n") + "\r\n";
}

const P = "jpcrp_cor:";

describe("decodeUtf16Csv", () => {
  it("UTF-16LE（BOM あり/なし）を文字列にする", () => {
    const text = '"a"\t"日本語"\r\n';
    const noBom = Buffer.from(text, "utf16le");
    const withBom = Buffer.concat([Buffer.from([0xff, 0xfe]), noBom]);
    expect(decodeUtf16Csv(new Uint8Array(noBom))).toBe(text);
    expect(decodeUtf16Csv(new Uint8Array(withBom))).toBe(text);
  });
});

describe("extractFacts", () => {
  const consolidatedRows = [
    row(`${P}NumberOfEmployees`, "CurrentYearInstant", "3716"),
    row(`${P}NumberOfEmployees`, "CurrentYearInstant_NonConsolidatedMember", "2477"),
    row(`${P}AverageAgeYearsInformationAboutReportingCompanyInformationAboutEmployees`, "CurrentYearInstant_NonConsolidatedMember", "36.9"),
    row(`${P}AverageLengthOfServiceYearsInformationAboutReportingCompanyInformationAboutEmployees`, "CurrentYearInstant_NonConsolidatedMember", "15.5"),
    row(`${P}AverageAnnualSalaryInformationAboutReportingCompanyInformationAboutEmployees`, "CurrentYearInstant_NonConsolidatedMember", "6621899"),
    row(`${P}NumberOfEmployees`, "CurrentYearInstant_NonConsolidatedMember_SomeSegmentMember", "807"),
    ...[
      ["Prior4YearDuration", "1235000000"],
      ["Prior3YearDuration", "2907000000"],
      ["Prior2YearDuration", "-3392000000"],
      ["Prior1YearDuration", "7558000000"],
      ["CurrentYearDuration", "8056000000"],
    ].map(([c, v]) => row(`${P}ProfitLossAttributableToOwnersOfParentSummaryOfBusinessResults`, c!, v!)),
    ...["Prior4YearDuration", "CurrentYearDuration"].map((c) =>
      row(`${P}NetIncomeLossSummaryOfBusinessResults`, `${c}_NonConsolidatedMember`, "999"),
    ),
  ];

  it("提出会社の従業員数・平均年齢・勤続・年収を取る（NonConsolidatedMember 優先、セグメントは無視）", () => {
    const f = extractFacts(toCsv(consolidatedRows));
    expect(f.employees).toBe(2477);
    expect(f.averageAge).toBe(36.9);
    expect(f.averageTenureYears).toBe(15.5);
    expect(f.averageAnnualSalaryYen).toBe(6621899);
  });

  it("連結があれば親会社株主帰属利益を古い→新しい順で5期取る（赤字は負数）", () => {
    const f = extractFacts(toCsv(consolidatedRows));
    expect(f.netIncomeHistory).toEqual([1235000000, 2907000000, -3392000000, 7558000000, 8056000000]);
  });

  it("連結がなければ単体の当期純利益（メンバーなし／NonConsolidatedMember）を使い、欠けた期は null", () => {
    const rows = [
      row(`${P}NetIncomeLossSummaryOfBusinessResults`, "Prior2YearDuration", "100"),
      row(`${P}NetIncomeLossSummaryOfBusinessResults`, "Prior1YearDuration", "-50"),
      row(`${P}NetIncomeLossSummaryOfBusinessResults`, "CurrentYearDuration", "70"),
      row(`${P}NumberOfEmployees`, "CurrentYearInstant", "120"),
    ];
    const f = extractFacts(toCsv(rows));
    expect(f.netIncomeHistory).toEqual([null, null, 100, -50, 70]);
    expect(f.employees).toBe(120);
  });

  it("IFRS の親会社所有者帰属利益も連結として扱う", () => {
    const rows = [row(`${P}ProfitLossAttributableToOwnersOfParentIFRSSummaryOfBusinessResults`, "CurrentYearDuration", "500")];
    expect(extractFacts(toCsv(rows)).netIncomeHistory).toEqual([null, null, null, null, 500]);
  });

  it("値が空・数値でないものは null（0 にしない）", () => {
    const rows = [
      row(`${P}NumberOfEmployees`, "CurrentYearInstant", ""),
      row(`${P}AverageAgeYearsInformationAboutReportingCompanyInformationAboutEmployees`, "CurrentYearInstant", "-"),
    ];
    const f = extractFacts(toCsv(rows));
    expect(f.employees).toBeNull();
    expect(f.averageAge).toBeNull();
    expect(f.averageAnnualSalaryYen).toBeNull();
    expect(f.netIncomeHistory).toEqual([null, null, null, null, null]);
  });

  it("カンマ区切りの数値も読める", () => {
    const rows = [row(`${P}NumberOfEmployees`, "CurrentYearInstant", "1,234")];
    expect(extractFacts(toCsv(rows)).employees).toBe(1234);
  });

  describe("平均年齢・平均勤続の月数", () => {
    const AGE = "AverageAgeYearsInformationAboutReportingCompanyInformationAboutEmployees";
    const AGE_M = "AverageAgeMonthsInformationAboutReportingCompanyInformationAboutEmployees";
    const TEN = "AverageLengthOfServiceYearsInformationAboutReportingCompanyInformationAboutEmployees";
    const TEN_M = "AverageLengthOfServiceMonthsInformationAboutReportingCompanyInformationAboutEmployees";
    const C = "CurrentYearInstant_NonConsolidatedMember";
    it("Months 要素があれば Years + Months/12（丸めない）", () => {
      const f = extractFacts(toCsv([row(P + AGE, C, "36"), row(P + AGE_M, C, "9"), row(P + TEN, C, "15"), row(P + TEN_M, C, "4")]));
      expect(f.averageAge).toBe(36.75);
      expect(f.averageTenureYears).toBe(15 + 4 / 12);
    });
    it("Months がなければ Years のみ、Months が数値でなければ無視", () => {
      expect(extractFacts(toCsv([row(P + AGE, C, "36.9")])).averageAge).toBe(36.9);
      expect(extractFacts(toCsv([row(P + AGE, C, "36"), row(P + AGE_M, C, "-")])).averageAge).toBe(36);
    });
    it("Years がなく Months だけなら null", () => {
      expect(extractFacts(toCsv([row(P + AGE_M, C, "9"), row(P + "NumberOfEmployees", C, "10")])).averageAge).toBeNull();
    });
  });

  describe("GC注記（財務諸表の注記ブロックの有無だけで判定）", () => {
    const NOTE_C = `${P}NotesUncertaintiesOfEntitysAbilityToContinueAsGoingConcernConsolidatedFinancialStatementsTextBlock`;
    const NOTE_N = `${P}NotesUncertaintiesOfEntitysAbilityToContinueAsGoingConcernFinancialStatementsTextBlock`;
    const RISK = `${P}MaterialMattersRelatingToGoingConcernEtcBusinessRisksTextBlock`;
    const emp = row(`${P}NumberOfEmployees`, "CurrentYearInstant", "10");
    it("連結の注記ブロックがあり中身があれば true", () => {
      expect(extractFacts(toCsv([emp, row(NOTE_C, "CurrentYearDuration", "継続企業の前提に重要な疑義を生じさせる事象又は状況が存在し…")])).goingConcernNote).toBe(true);
    });
    it("個別の注記ブロックでも true", () => {
      expect(extractFacts(toCsv([emp, row(NOTE_N, "CurrentYearDuration", "<p>当社は継続企業の前提に重要な疑義…</p>")])).goingConcernNote).toBe(true);
    });
    it("注記ブロックが空（空白・タグのみ）なら false", () => {
      expect(extractFacts(toCsv([emp, row(NOTE_C, "CurrentYearDuration", "  <p> </p> ")])).goingConcernNote).toBe(false);
    });
    it("注記ブロックが「該当事項はありません」等だけなら false", () => {
      for (const text of ["該当事項はありません。", "<p>該当事項なし</p>", "  該当事項はございません。 "]) {
        expect(extractFacts(toCsv([emp, row(NOTE_C, "CurrentYearDuration", text)])).goingConcernNote).toBe(false);
      }
    });
    it("事業等のリスク欄のテキストは判定に使わない（該当事項なし・認められない・疑義の記載があっても false）", () => {
      for (const text of ["該当事項はありません。", "継続企業の前提に重要な疑義を生じさせるような事象又は状況は認められません。", "重要な疑義を生じさせるような状況が存在しております。"]) {
        expect(extractFacts(toCsv([emp, row(RISK, "FilingDateInstant", text)])).goingConcernNote).toBe(false);
      }
    });
    it("注記要素が無ければ false、主要項目が1つも取れない CSV は null", () => {
      expect(extractFacts(toCsv([emp])).goingConcernNote).toBe(false);
      expect(extractFacts(toCsv([row(`${P}Other`, "CurrentYearInstant", "1")])).goingConcernNote).toBeNull();
    });
  });

  it("見出しが想定と違えば例外", () => {
    expect(() => extractFacts('"a"\t"b"\r\n"1"\t"2"\r\n')).toThrow();
  });
});
