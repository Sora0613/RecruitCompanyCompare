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

  describe("平均年間給与の外れ値（100万円以上5000万円以下のみ採用）", () => {
    const sal = (v: string) =>
      extractFacts(toCsv([row(`${P}NumberOfEmployees`, "CurrentYearInstant", "10"), row(`${P}AverageAnnualSalaryInformationAboutReportingCompanyInformationAboutEmployees`, "CurrentYearInstant", v)])).averageAnnualSalaryYen;
    it("範囲外は null", () => {
      for (const v of ["4950", "6132", "999999", "50000001", "60010000", "5247000000", "7567272000000"]) expect(sal(v)).toBeNull();
    });
    it("境界値は採用", () => {
      expect(sal("1000000")).toBe(1000000);
      expect(sal("50000000")).toBe(50000000);
    });
  });

  describe("連結従業員数", () => {
    it("連結（メンバーなし）と単体（NonConsolidatedMember）が両方あれば、メンバーなしを連結として取る", () => {
      const f = extractFacts(toCsv(consolidatedRows));
      expect(f.consolidatedEmployees).toBe(3716);
      expect(f.employees).toBe(2477);
    });
    it("連結を作成しない会社（単体のみ）は null、セグメント別の値は連結扱いにしない", () => {
      const rows = [row(`${P}NumberOfEmployees`, "CurrentYearInstant", "120")];
      expect(extractFacts(toCsv(rows)).consolidatedEmployees).toBeNull();
      const seg = [
        row(`${P}NumberOfEmployees`, "CurrentYearInstant_NonConsolidatedMember", "2477"),
        row(`${P}NumberOfEmployees`, "CurrentYearInstant_SomeSegmentMember", "1211"),
      ];
      expect(extractFacts(toCsv(seg)).consolidatedEmployees).toBeNull();
    });
    it("連結の値が数値でなければ null", () => {
      const rows = [row(`${P}NumberOfEmployees`, "CurrentYearInstant", "-"), row(`${P}NumberOfEmployees`, "CurrentYearInstant_NonConsolidatedMember", "10")];
      expect(extractFacts(toCsv(rows)).consolidatedEmployees).toBeNull();
    });
  });

  describe("男性労働者の育児休業取得率（提出会社の指標、0〜100の%）", () => {
    const ACT = "CalculatedBasedOnProvisionsOfActOnPromotionOfWomensActiveEngagementInProfessionalLife";
    const ART1 = "CalculatedBasedOnProvisionsOfArticle714Item1OfOrdinanceForEnforcementOfActOnChildcareLeaveCaregiverLeaveAndOtherMeasuresForTheWelfareOfWorkersCaringForChildrenOrOtherFamilyMembers";
    const ART2 = "CalculatedBasedOnProvisionsOfArticle714Item2OfOrdinanceForEnforcementOfActOnChildcareLeaveCaregiverLeaveAndOtherMeasuresForTheWelfareOfWorkersCaringForChildrenOrOtherFamilyMembers";
    const TAIL = "RatioOfMaleEmployeesTakingChildcareLeaveMetricsOfReportingCompany";
    const C = "CurrentYearInstant_NonConsolidatedMember";
    const el = (who: string, method: string) => `${P}${who}${method}${TAIL}`;
    const rate = (rows: string[][]) => extractFacts(toCsv([row(`${P}NumberOfEmployees`, C, "10"), ...rows])).maleParentalLeaveRate;

    it("比率（0.888）を%（88.8）に直す", () => {
      expect(rate([row(el("AllEmployees", ART1), C, "0.888")])).toBe(88.8);
    });
    it("0以上500以下の範囲外（900%・10000%・負）は null", () => {
      expect(rate([row(el("AllEmployees", ACT), C, "9")])).toBeNull();
      expect(rate([row(el("AllEmployees", ACT), C, "100")])).toBeNull();
      expect(rate([row(el("AllEmployees", ACT), C, "-0.1")])).toBeNull();
      expect(rate([row(el("AllEmployees", ACT), C, "5")])).toBe(500);
      expect(rate([row(el("AllEmployees", ACT), C, "0")])).toBe(0);
    });
    it("100%超の値も切らない", () => {
      expect(rate([row(el("AllEmployees", ACT), C, "1.25")])).toBe(125);
    });
    it("0%は 0（null ではない）", () => {
      expect(rate([row(el("AllEmployees", ACT), C, "0")])).toBe(0);
    });
    it("算出方法の優先順位：女性活躍推進法 > 育介法1号 > 育介法2号", () => {
      const all = [row(el("AllEmployees", ART2), C, "0.2"), row(el("AllEmployees", ART1), C, "0.3"), row(el("AllEmployees", ACT), C, "0.4")];
      expect(rate(all)).toBe(40);
      expect(rate(all.slice(0, 2))).toBe(30);
      expect(rate(all.slice(0, 1))).toBe(20);
    });
    it("全労働者を優先し、なければ正規雇用（算出方法より労働者区分を先に見る）", () => {
      const rows = [row(el("RegularEmployees", ACT), C, "0.5"), row(el("AllEmployees", ART2), C, "0.1")];
      expect(rate(rows)).toBe(10);
      expect(rate(rows.slice(0, 1))).toBe(50);
    });
    it("非正規雇用・連結子会社の指標・セグメント等のコンテキストは使わない", () => {
      const rows = [
        row(el("NonRegularEmployees", ACT), C, "0.9"),
        row(`${P}AllEmployeesRatioOfMaleEmployeesTakingChildcareLeaveMetricsOfConsolidatedSubsidiaries`, "CurrentYearInstant_Row1Member", "0.7"),
        row(el("AllEmployees", ACT), "CurrentYearInstant_Row1Member", "0.6"),
        row(el("AllEmployees", ACT), "Prior1YearInstant_NonConsolidatedMember", "0.3"),
      ];
      expect(rate(rows)).toBeNull();
    });
    it("連結を作らない会社のメンバーなしコンテキストも読む／無ければ null／数値でなければ null", () => {
      expect(rate([row(el("AllEmployees", ACT), "CurrentYearInstant", "0.25")])).toBe(25);
      expect(rate([])).toBeNull();
      expect(rate([row(el("AllEmployees", ACT), C, "-")])).toBeNull();
    });
    it("優先側が空値なら次の候補を使う", () => {
      expect(rate([row(el("AllEmployees", ACT), C, ""), row(el("AllEmployees", ART1), C, "0.3")])).toBe(30);
    });

    describe("拡張要素へのフォールバック", () => {
      const X = "jpcrp030000-asr_E00001-000:";
      const ext = (name: string) => `${X}${name}${TAIL}`;
      it("標準要素があればそれを優先する", () => {
        expect(rate([row(ext("AllEmployees"), C, "0.9"), row(el("RegularEmployees", ACT), C, "0.5")])).toBe(50);
      });
      it("標準が無く AllEmployees の拡張要素があれば採用（算出方法なしの名前も可）", () => {
        expect(rate([row(ext("AllEmployees"), C, "0.75")])).toBe(75);
        expect(rate([row(ext("AllEmployees"), "CurrentYearInstant", "0.6")])).toBe(60);
      });
      it("AllEmployees → RegularEmployees の順、各内で算出方法は 女性活躍推進法 > 1号 > 2号", () => {
        const rows = [row(ext("RegularEmployees"), C, "0.2"), row(ext("AllEmployees" + ART2), C, "0.3"), row(ext("AllEmployees" + ART1), C, "0.4")];
        expect(rate(rows)).toBe(40);
        expect(rate(rows.slice(0, 2))).toBe(30);
        expect(rate(rows.slice(0, 1))).toBe(20);
      });
      it("WomenS の表記ゆれを吸収する", () => {
        const wom = ACT.replace("WomensActive", "WomenSActive");
        expect(rate([row(ext("AllEmployees" + wom), C, "0.8")])).toBe(80);
      });
      it("範囲外は null", () => {
        expect(rate([row(ext("AllEmployees"), C, "9")])).toBeNull();
      });
      it("Row〇Member など対象外コンテキストは使わない", () => {
        expect(rate([row(ext("AllEmployees"), "CurrentYearInstant_Row1Member", "0.8")])).toBeNull();
      });
      it("カゴメ：職種別（CareerTrack/TechnicalTrack）のみなら null", () => {
        const k = "jpcrp030000-asr_E00444-000:";
        expect(rate([row(`${k}CareerTrackEmployees${TAIL}`, C, "0.793"), row(`${k}TechnicalTrackEmployees${TAIL}`, C, "1.00")])).toBeNull();
      });
      it("レンゴー：管理職・一般職など職種別のみなら null", () => {
        const k = "jpcrp030000-asr_E00659-000:";
        const w = "CalculatedBasedOnProvisionsOfActOnPromotionOfWomenSActiveEngagementInProfessionalLife";
        expect(rate([row(`${k}ManagersRegularEmployees${w}${TAIL}`, C, "0.5"), row(`${k}PartTimeEmployees${TAIL}`, C, "0.1")])).toBeNull();
      });
      it("富士フイルムHD：連結子会社の指標のみなら null", () => {
        const rows = [
          row(`${P}AllEmployeesRatioOfMaleEmployeesTakingChildcareLeaveMetricsOfConsolidatedSubsidiaries`, "CurrentYearInstant_Row1Member", "0.7"),
          row(`${P}AllEmployeesRatioOfMaleEmployeesTakingChildcareLeaveMetricsOfConsolidatedSubsidiaries`, "CurrentYearInstant_NonConsolidatedMember", "0.7"),
        ];
        expect(rate(rows)).toBeNull();
      });
      it("AllEmployees の後に未知の語が付く名前は使わない", () => {
        expect(rate([row(ext("AllEmployeesExcludingManagers"), C, "0.8")])).toBeNull();
      });
    });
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
    it("見出し付きの「該当事項はありません」は false（実データ）", () => {
      for (const text of [
        "(継続企業の前提に関する事項)該当事項はありません。 ",
        "(継続企業の前提に関する事項)\u3000該当事項はありません。 ",
        "(継続企業の前提に関する注記)該当事項はありません。\u3000",
        "（継続企業の前提に関する事項）\u3000該当事項はありません。",
        "<p>【継続企業の前提に関する注記】</p><p>該当事項はありません。</p>",
        "(継続企業の前提に関する事項)",
      ]) {
        expect(extractFacts(toCsv([emp, row(NOTE_C, "CurrentYearDuration", text)])).goingConcernNote).toBe(false);
      }
    });
    it("見出し付きで実際に疑義がある注記は true（アンジェスの例）", () => {
      const text = "(継続企業の前提に関する事項)医薬品事業は、全ての開発投資を補うに足る収益は生じておりません。そのため、継続企業の前提に重要な疑義を生じさせるような状況が存在しております。このような環境のもと、…";
      expect(extractFacts(toCsv([emp, row(NOTE_C, "CurrentYearDuration", text)])).goingConcernNote).toBe(true);
    });
    it("疑義を否定する文は false、判断できない文面も false", () => {
      for (const text of [
        "継続企業の前提に重要な疑義を生じさせるような事象又は状況は存在しておりません。",
        "重要な不確実性は認められません。",
        "当社は事業を継続しております。",
      ]) {
        expect(extractFacts(toCsv([emp, row(NOTE_C, "CurrentYearDuration", text)])).goingConcernNote).toBe(false);
      }
    });
    it("連結が該当なしでも個別に疑義があれば true（どれか1つでも true）", () => {
      expect(
        extractFacts(toCsv([emp, row(NOTE_C, "CurrentYearDuration", "該当事項はありません。"), row(NOTE_N, "CurrentYearDuration", "重要な不確実性が存在しております。")])).goingConcernNote,
      ).toBe(true);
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

describe("extractFacts（有価証券届出書 docType=registrationStatement）", () => {
  const rows = [
    row(`${P}NumberOfEmployees`, "Prior1YearInstant_NonConsolidatedMember", "120"),
    row(`${P}NumberOfEmployees`, "Prior1YearInstant", "900"),
    row(`${P}NumberOfEmployees`, "Prior2YearInstant_NonConsolidatedMember", "100"),
    row(`${P}AverageAgeYearsInformationAboutReportingCompanyInformationAboutEmployees`, "Prior1YearInstant_NonConsolidatedMember", "40"),
    row(`${P}AverageAnnualSalaryInformationAboutReportingCompanyInformationAboutEmployees`, "Prior1YearInstant_NonConsolidatedMember", "7000000"),
    ...[["Prior5YearDuration", "1"], ["Prior4YearDuration", "2"], ["Prior3YearDuration", "3"], ["Prior2YearDuration", "-4"], ["Prior1YearDuration", "5"]].map(([c, v]) =>
      row(`${P}ProfitLossAttributableToOwnersOfParentSummaryOfBusinessResults`, c!, v!),
    ),
    row(`${P}AllEmployeesRatioOfMaleEmployeesTakingChildcareLeaveMetricsOfReportingCompany`, "Prior1YearInstant_NonConsolidatedMember", "0.5"),
    row(`${P}NotesUncertaintiesOfEntitysAbilityToContinueAsGoingConcernFinancialStatementsTextBlock`, "Prior1YearInstant", "重要な疑義を生じさせるような事象又は状況が存在しております。"),
  ];
  const f = extractFacts(toCsv(rows), "registrationStatement");
  it("最新期を Prior1Year として読み、純利益は Prior5〜Prior1 の5期", () => {
    expect(f.employees).toBe(120);
    expect(f.consolidatedEmployees).toBe(900);
    expect(f.averageAge).toBe(40);
    expect(f.averageAnnualSalaryYen).toBe(7000000);
    expect(f.netIncomeHistory).toEqual([1, 2, 3, -4, 5]);
    expect(f.maleParentalLeaveRate).toBe(50);
  });
  it("継続企業の前提の注記は届出書では判定しない（null）", () => {
    expect(f.goingConcernNote).toBeNull();
  });
  it("有報の読み方（CurrentYear）では届出書の値は取れない", () => {
    expect(extractFacts(toCsv(rows)).employees).toBeNull();
  });
});

describe("extractFacts（届出書に CurrentYear がある場合・RecentDate の従業員の状況）", () => {
  const PL = `${P}ProfitLossAttributableToOwnersOfParentSummaryOfBusinessResults`;
  const rows = [
    row(`${P}NumberOfEmployees`, "Prior1YearInstant_NonConsolidatedMember", "51"),
    row(`${P}NumberOfEmployees`, "CurrentYearInstant_NonConsolidatedMember", "75"),
    row(`${P}NumberOfEmployees`, "CurrentYearInstant", "119"),
    row(`${P}AverageAgeYearsInformationAboutReportingCompanyInformationAboutEmployees`, "RecentDateInstant_NonConsolidatedMember", "33.1"),
    row(`${P}AverageLengthOfServiceYearsInformationAboutReportingCompanyInformationAboutEmployees`, "RecentDateInstant_NonConsolidatedMember", "2.3"),
    row(`${P}AverageAnnualSalaryInformationAboutReportingCompanyInformationAboutEmployees`, "RecentDateInstant_NonConsolidatedMember", "5400000"),
    row(PL, "Prior1YearDuration", "291"),
    row(PL, "CurrentYearDuration", "617"),
  ];
  const f = extractFacts(toCsv(rows), "registrationStatement");
  it("CurrentYear を最新期として読む（1期古い値にしない）", () => {
    expect(f.netIncomeHistory).toEqual([null, null, null, 291, 617]);
    expect(f.employees).toBe(75);
    expect(f.consolidatedEmployees).toBe(119);
  });
  it("平均年齢・勤続・年収は RecentDateInstant から取る", () => {
    expect([f.averageAge, f.averageTenureYears, f.averageAnnualSalaryYen]).toEqual([33.1, 2.3, 5400000]);
  });
});
