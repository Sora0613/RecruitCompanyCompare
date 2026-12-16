import { describe, expect, it } from "vitest";
import { checkCompanyCount, checkCoverage } from "./guard";

describe("checkCompanyCount", () => {
  it("前回データがなければ常に OK", () => {
    expect(checkCompanyCount(null, 10).ok).toBe(true);
  });
  it("前回の80%以上なら OK（ちょうど80%も OK）", () => {
    expect(checkCompanyCount(100, 80).ok).toBe(true);
    expect(checkCompanyCount(100, 120).ok).toBe(true);
  });
  it("80%未満なら NG で理由を返す", () => {
    const r = checkCompanyCount(100, 79);
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/79/);
  });
  it("0社は前回が0でも NG", () => {
    expect(checkCompanyCount(null, 0).ok).toBe(false);
  });
});

describe("checkCoverage", () => {
  it("有報から値が取れた会社が半分未満なら NG（API障害の取りこぼし検知）", () => {
    expect(checkCoverage(100, 49).ok).toBe(false);
    expect(checkCoverage(100, 50).ok).toBe(true);
  });
});
