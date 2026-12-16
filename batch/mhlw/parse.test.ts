import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAsOfDate, parseJapaneseDate, parseMhlwPages, type PdfPage } from "./parse";

const pages = JSON.parse(readFileSync(new URL("../__fixtures__/mhlw-items.json", import.meta.url), "utf8")) as PdfPage[];

describe("parseJapaneseDate", () => {
  it.each([
    ["R7.12.17", "2025-12-17"],
    ["R8.2.2", "2026-02-02"],
    ["R1.5.1", "2019-05-01"],
    ["H31.4.30", "2019-04-30"],
    ["令和８年11月30日", "2026-11-30"],
    ["令和元年5月1日", "2019-05-01"],
  ])("%s -> %s", (input, expected) => {
    expect(parseJapaneseDate(input)).toBe(expected);
  });
  it("解釈できなければ null", () => {
    expect(parseJapaneseDate("abc")).toBeNull();
    expect(parseJapaneseDate("R7.13.40")).toBeNull();
  });
});

describe("parseAsOfDate", () => {
  it("表紙の「掲載日：令和８年11月30日」を取る", () => {
    expect(parseAsOfDate(pages[0]!)).toBe("2026-11-30");
  });
  it("なければ null", () => {
    expect(parseAsOfDate([{ x: 0, y: 0, str: "あ" }])).toBeNull();
  });
});

describe("parseMhlwPages（実PDFから切り出したフィクスチャ）", () => {
  const { asOf, cases } = parseMhlwPages(pages);

  it("掲載日と件数", () => {
    expect(asOf).toBe("2026-11-30");
    expect(cases).toHaveLength(4);
  });

  it("複数行にまたがるセルを結合し、労働局ごとに分解する", () => {
    expect(cases[0]).toEqual({
      bureau: "北海道労働局",
      name: "田中石灰工業（株）",
      location: "北海道上川郡当麻町",
      publishedDate: "2025-12-17",
      law: "労働安全衛生法第20条、労働安全衛生規則第107条",
      summary: "機械の掃除等を行う際、起動装置に表示板を取り付ける等の措置を講じていなかったもの",
    });
    expect(cases[1]!.name).toBe("渡部建設（株）");
    expect(cases[3]!.name).toBe("（有）中川基礎工業");
    expect(cases[1]!.publishedDate).toBe("2026-02-02");
    expect(cases[2]!.location).toBe("北海道札幌市中央区");
    expect(cases[2]!.summary).toBe("廃水処理層内で、作業を行わせるに当たり、酸素欠乏危険作業主任者に酸素及び硫化水素濃度を測定させなかったもの");
  });

  it("「その他参考事項」（送検日）は概要に混ぜない", () => {
    expect(cases.every((c) => !c.summary.includes("送検"))).toBe(true);
  });
});

describe("parseMhlwPages（列境界付近の「送検」表記）", () => {
  it("その他参考事項が事案概要の列に食い込んでも概要に混ぜない", () => {
    const page: PdfPage = [
      { x: 40, y: 500, str: "福岡労働局" },
      { x: 68, y: 490, str: "企業・事業場名称" },
      { x: 40, y: 462, str: "テスト工業（有）" },
      { x: 181, y: 462, str: "福岡県糟屋郡宇美町" },
      { x: 280, y: 462, str: "R8.3.12" },
      { x: 325, y: 462, str: "労働安全衛生法第61条" },
      { x: 494, y: 468, str: "無資格者がフォークリフトを運転したもの" },
      { x: 487, y: 457, str: "R8.3.12送検" },
      { x: 494, y: 446, str: "ただし書きもの R8.3.12送検" },
    ];
    const { cases } = parseMhlwPages([[], page]);
    expect(cases[0]!.summary).toBe("無資格者がフォークリフトを運転したものただし書きもの");
  });
});
