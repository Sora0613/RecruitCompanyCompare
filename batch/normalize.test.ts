import { describe, expect, it } from "vitest";
import { extractPrefecture, normalizeCompanyName, stripPrefecture } from "./normalize";

describe("normalizeCompanyName", () => {
  it.each([
    ["株式会社　サカタのタネ", "サカタのタネ"],
    ["カネコ種苗株式会社", "カネコ種苗"],
    ["田中石灰工業（株）", "田中石灰工業"],
    ["㈱イーグル", "イーグル"],
    ["（有）中川基礎工業", "中川基礎工業"],
    ["ＡＢＣ　Ｈｏｌｄｉｎｇｓ 株式会社", "ABC Holdings"],
    ["（株）ＮＥＸＴ ＯＮＥ", "NEXT ONE"],
    ["株式会社ＮｅｘＴｏｎｅ", "NexTone"],
    ["Ａ　　Ｂ　株式会社", "A B"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeCompanyName(input)).toBe(expected);
  });
});

describe("extractPrefecture / stripPrefecture", () => {
  it("先頭の都道府県を取り出す", () => {
    expect(extractPrefecture("北海道上川郡当麻町")).toBe("北海道");
    expect(extractPrefecture("東京都千代田区丸の内")).toBe("東京都");
    expect(extractPrefecture("神奈川県横浜市")).toBe("神奈川県");
    expect(extractPrefecture("京都府京都市")).toBe("京都府");
    expect(extractPrefecture("鹿児島県鹿児島市")).toBe("鹿児島県");
  });
  it("都道府県がなければ null", () => {
    expect(extractPrefecture("前橋市古市町")).toBeNull();
    expect(extractPrefecture("")).toBeNull();
  });
  it("stripPrefecture は都道府県を除いた残りを返す", () => {
    expect(stripPrefecture("北海道上川郡当麻町")).toBe("上川郡当麻町");
    expect(stripPrefecture("前橋市古市町")).toBe("前橋市古市町");
  });
});
