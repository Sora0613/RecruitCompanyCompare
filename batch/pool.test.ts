import { describe, expect, it } from "vitest";
import { mapPool } from "./pool";

describe("mapPool", () => {
  it("結果を入力順で返し、同時実行数を超えない", async () => {
    let running = 0;
    let max = 0;
    const out = await mapPool([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      running++;
      max = Math.max(max, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14]);
    expect(max).toBe(3);
  });
  it("空配列・同時実行数が項目数より多くても動く", async () => {
    expect(await mapPool([], 3, async (x) => x)).toEqual([]);
    expect(await mapPool([1], 5, async (x) => x)).toEqual([1]);
  });
  it("例外は呼び出し側に伝わる", async () => {
    await expect(mapPool([1, 2], 2, async () => { throw new Error("x"); })).rejects.toThrow("x");
  });
  it("index を渡す", async () => {
    expect(await mapPool(["a", "b"], 2, async (_x, i) => i)).toEqual([0, 1]);
  });
});
