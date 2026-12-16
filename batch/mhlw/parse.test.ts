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

describe("parseMhlwPages（未カバー分岐・追加）", () => {
  const head = (y = 490): PdfPage => [
    { x: 40, y: 500, str: "福岡労働局" },
    { x: 68, y, str: "企業・事業場名称" },
  ];
  const caseItems = (y: number, name: string, date = "R8.3.12"): PdfPage => [
    { x: 40, y, str: name },
    { x: 181, y, str: "福岡県" },
    { x: 280, y, str: date },
    { x: 325, y, str: "労働安全衛生法第61条" },
    { x: 494, y, str: "概要" },
  ];

  it("空配列・表紙のみなら事案0件、asOf は表紙から（表紙が空なら null）", () => {
    expect(parseMhlwPages([])).toEqual({ asOf: null, cases: [] });
    expect(parseMhlwPages([[]])).toEqual({ asOf: null, cases: [] });
    expect(parseMhlwPages([[{ x: 0, y: 0, str: "掲載日：令和８年11月30日" }]])).toEqual({ asOf: "2026-11-30", cases: [] });
  });
  it("見出しのないページは読み飛ばす", () => {
    const { cases } = parseMhlwPages([[], caseItems(462, "A工業")]);
    expect(cases).toEqual([]);
  });
  it("見出しはあるが公表日セルがないページは読み飛ばす", () => {
    const { cases } = parseMhlwPages([[], [...head(), { x: 40, y: 462, str: "A工業" }]]);
    expect(cases).toEqual([]);
  });
  it("労働局名は次のページに引き継がれる（そのページに労働局名がない場合）", () => {
    const p2 = [...head(), ...caseItems(462, "A工業")];
    const p3 = [{ x: 68, y: 490, str: "企業・事業場名称" }, ...caseItems(462, "B商事", "R8.4.1")];
    const { cases } = parseMhlwPages([[], p2, p3]);
    expect(cases.map((c) => [c.bureau, c.name])).toEqual([
      ["福岡労働局", "A工業"],
      ["福岡労働局", "B商事"],
    ]);
  });
  it("別ページで労働局名が変われば切り替わる", () => {
    const p3 = [{ x: 40, y: 500, str: "東京労働局" }, ...head().slice(1), ...caseItems(462, "B商事")];
    const { cases } = parseMhlwPages([[], [...head(), ...caseItems(462, "A工業")], p3]);
    expect(cases.map((c) => c.bureau)).toEqual(["福岡労働局", "東京労働局"]);
  });
  it("見出しより上の items・空白のみの items は本文に含めない", () => {
    const page = [...head(), { x: 40, y: 600, str: "ページ見出しゴミ" }, { x: 40, y: 462, str: "   " }, ...caseItems(462, "A工業")];
    const { cases } = parseMhlwPages([[], page]);
    expect(cases).toHaveLength(1);
    expect(cases[0]!.name).toBe("A工業");
  });
  it("存在しない日付（R7.13.40）の行は事案として出さない", () => {
    const page = [...head(), ...caseItems(462, "A工業", "R7.13.40"), ...caseItems(400, "B商事")];
    const { cases } = parseMhlwPages([[], page]);
    expect(cases.map((c) => c.name)).toEqual(["B商事"]);
  });
  it("複数事案は y が最も近い公表日セルに振り分けられ、複数行セルは連結される", () => {
    const page = [
      ...head(),
      ...caseItems(462, "A工業"),
      { x: 40, y: 470, str: "（本社）" },
      ...caseItems(400, "B商事"),
      { x: 325, y: 410, str: "労働基準法第32条" },
    ];
    const { cases } = parseMhlwPages([[], page]);
    expect(cases).toHaveLength(2);
    expect(cases[0]!.name).toBe("（本社）A工業"); // y 降順で連結
    expect(cases[1]!.law).toBe("労働基準法第32条、労働安全衛生法第61条");
  });
  it("列境界ちょうどの x は右の列に入る（所在地 175 / 公表日 268）", () => {
    const page = [
      ...head(),
      { x: 40, y: 462, str: "名称" },
      { x: 175, y: 462, str: "所在地X" },
      { x: 268, y: 462, str: "R8.3.12" },
    ];
    const { cases } = parseMhlwPages([[], page]);
    expect(cases[0]).toMatchObject({ name: "名称", location: "所在地X", publishedDate: "2026-03-12" });
  });
});

describe("parseJapaneseDate / parseAsOfDate（追加）", () => {
  it.each([
    ["H1.1.1", "1989-01-01"],
    ["S64.1.7", "1989-01-07"],
    ["T15.12.25", "1926-12-25"],
    ["平成31年4月30日", "2019-04-30"],
    ["昭和64年1月7日", "1989-01-07"],
  ])("%s -> %s", (i, e) => expect(parseJapaneseDate(i)).toBe(e));
  it.each(["", "R7.0.1", "R7.1.0", "R7.12.32", "令和8年13月1日", "令和8年1月0日", "X7.1.1"])("%j は null", (i) => {
    expect(parseJapaneseDate(i)).toBeNull();
  });
  it("掲載日の記載があっても日付が解釈できなければ null", () => {
    expect(parseAsOfDate([{ x: 0, y: 0, str: "掲載日：未定" }])).toBeNull();
  });
});

describe("parseJapaneseDate（実在しない日付）", () => {
  // 既知バグ: ymd() は 1..31 の範囲しか見ないため、2月30日・4月31日などが通ってしまう
  it("実在しない暦日（R7.2.30, R7.4.31）は null", () => {
    expect(parseJapaneseDate("R7.2.30")).toBeNull();
    expect(parseJapaneseDate("R7.4.31")).toBeNull();
  });
});
