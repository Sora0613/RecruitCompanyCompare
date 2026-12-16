import { describe, expect, it } from "vitest";
import { parseDelimited } from "./csv";

describe("parseDelimited", () => {
  it("カンマ区切り・クォート・CRLF", () => {
    const rows = parseDelimited('"a","b,c","d""e"\r\n"1","2","3"\r\n', ",");
    expect(rows).toEqual([
      ["a", "b,c", 'd"e'],
      ["1", "2", "3"],
    ]);
  });
  it("タブ区切り・値の中の改行", () => {
    const rows = parseDelimited('"x"\t"y\nz"\t"w"\r\n', "\t");
    expect(rows).toEqual([["x", "y\nz", "w"]]);
  });
  it("末尾に改行がなくても、空行は無視する", () => {
    expect(parseDelimited('"a"\r\n\r\n"b"', ",")).toEqual([["a"], ["b"]]);
  });
});
