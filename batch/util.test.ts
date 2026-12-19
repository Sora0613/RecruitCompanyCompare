import { describe, expect, it } from "vitest";
import { parseBatchLimit } from "./config";
import { errorMessage } from "./errors";
import { jstDateString, toJstIso } from "./time";
import { unzipCsv } from "./zip";
import { zipSync } from "fflate";

describe("parseBatchLimit", () => {
  it("未設定・空は null、正の整数は数値", () => {
    expect(parseBatchLimit(undefined)).toBeNull();
    expect(parseBatchLimit("")).toBeNull();
    expect(parseBatchLimit("50")).toBe(50);
  });
  it("整数>0 でなければ例外", () => {
    for (const v of ["0", "-1", "1.5", "abc", "1e3x", " "]) expect(() => parseBatchLimit(v)).toThrow(/BATCH_LIMIT/);
  });
});

describe("errorMessage", () => {
  it("Error はメッセージ、それ以外は文字列化", () => {
    expect(errorMessage(new Error("a"))).toBe("a");
    expect(errorMessage("b")).toBe("b");
    expect(errorMessage(null)).toBe("null");
  });
});

describe("JST 時刻", () => {
  it("toJstIso は +09:00 の ISO 文字列", () => {
    expect(toJstIso(new Date("2026-12-15T16:30:05.123Z"))).toBe("2026-12-16T01:30:05+09:00");
  });
  it("jstDateString は JST の日付", () => {
    expect(jstDateString(new Date("2026-12-15T16:00:00Z"))).toBe("2026-12-16");
  });
});

describe("unzipCsv", () => {
  it(".csv だけ展開する", () => {
    const zip = zipSync({ "a.csv": new Uint8Array([1, 2]), "b.txt": new Uint8Array([3]), "c.CSV": new Uint8Array([4]) });
    expect(Object.keys(unzipCsv(zip, 1000)).sort()).toEqual(["a.csv", "c.CSV"]);
  });
  it("上限を超える CSV は例外", () => {
    const zip = zipSync({ "a.csv": new Uint8Array(100) });
    expect(() => unzipCsv(zip, 50)).toThrow(/上限/);
  });
  it("上限を超える .csv 以外は無視（展開もしない）", () => {
    const zip = zipSync({ "a.csv": new Uint8Array(10), "big.bin": new Uint8Array(100) });
    expect(Object.keys(unzipCsv(zip, 50))).toEqual(["a.csv"]);
  });
});
