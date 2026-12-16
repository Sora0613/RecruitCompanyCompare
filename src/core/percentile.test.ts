import { describe, expect, it } from "vitest";
import { percentile } from "./percentile";

describe("percentile (PERCENTILE.INC 相当)", () => {
  it("空配列は null", () => {
    expect(percentile([], 50)).toBeNull();
  });
  it("1要素はその値", () => {
    expect(percentile([7], 40)).toBe(7);
  });
  it("中央値（奇数）", () => {
    expect(percentile([3, 1, 2], 50)).toBe(2);
  });
  it("線形補間（偶数の中央値）", () => {
    expect(percentile([1, 2, 3, 4], 50)).toBe(2.5);
  });
  it("40パーセンタイルの補間", () => {
    // rank = 0.4 * 4 = 1.6 → 20 + 0.6*(30-20)
    expect(percentile([10, 20, 30, 40, 50], 40)).toBeCloseTo(26);
  });
  it("0 と 100 は最小・最大", () => {
    expect(percentile([5, 1, 9], 0)).toBe(1);
    expect(percentile([5, 1, 9], 100)).toBe(9);
  });
  it("入力配列を破壊しない", () => {
    const a = [3, 1, 2];
    percentile(a, 50);
    expect(a).toEqual([3, 1, 2]);
  });
});
