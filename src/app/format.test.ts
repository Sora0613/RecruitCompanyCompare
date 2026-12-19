import { formatDate, formatMonth, formatIndustryRank, formatEdinetSource } from "./format";

describe("format", () => {
  it("YYYY-MM-DD を YYYY年M月D日 にする", () => {
    expect(formatDate("2026-12-01")).toBe("2026年12月1日");
    expect(formatDate("2026-03-09")).toBe("2026年3月9日");
  });
  it("YYYY-MM-DD を YYYY年M月 にする", () => {
    expect(formatMonth("2026-03-31")).toBe("2026年3月");
  });
  it("ISO日時は JST の日付にする", () => {
    expect(formatDate("2026-12-16T00:00:00+09:00")).toBe("2026年12月16日");
    expect(formatDate("2026-12-15T16:00:00Z")).toBe("2026年12月16日");
    expect(formatDate("2026-12-16T00:00:00Z")).toBe("2026年12月16日");
    expect(formatMonth("2026-11-30T20:00:00Z")).toBe("2026年12月");
  });
  it("不正な値はそのまま返す", () => {
    expect(formatDate("abc")).toBe("abc");
    expect(formatDate("2026-99-99T99:00:00Z")).toBe("2026-99-99T99:00:00Z");
  });
});

describe("formatIndustryRank", () => {
  it("上位50%以内なら「上位 N%」", () => {
    expect(formatIndustryRank(25)).toBe("同じ業種の中で上位 25%");
    expect(formatIndustryRank(50)).toBe("同じ業種の中で上位 50%");
  });
  it("50%を超えたら「中央値以下」と表示する", () => {
    expect(formatIndustryRank(51)).toBe("同じ業種の中央値以下");
    expect(formatIndustryRank(100)).toBe("同じ業種の中央値以下");
  });
});

describe("formatEdinetSource", () => {
  it("有価証券報告書は決算期で表示する（docType 省略時も同じ）", () => {
    expect(formatEdinetSource({ docId: "D", periodEnd: "2026-03-31" })).toBe("有価証券報告書（2026年3月期）");
    expect(formatEdinetSource({ docId: "D", periodEnd: "2026-03-31", docType: "annualReport" })).toBe("有価証券報告書（2026年3月期）");
  });
  it("有価証券届出書は提出日で表示する（決算期と誤解させない）", () => {
    expect(formatEdinetSource({ docId: "D", periodEnd: "2026-09-12", docType: "registrationStatement" })).toBe(
      "有価証券届出書（2026年9月12日提出）",
    );
  });
});
