// @vitest-environment jsdom
import { beforeEach } from "vitest";
import { DEFAULT_SETTINGS } from "../core";
import { loadSettings, SETTINGS_KEY } from "./settings";

beforeEach(() => localStorage.clear());

describe("loadSettings", () => {
  it("未保存なら既定値", () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
  it("古い stability キーや不正値は無視し、有効な値だけ読む", () => {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ strictness: { salary: "strict", holiday: "bogus", stability: "loose", tenure: "strict", workstyle: "loose" } }),
    );
    expect(loadSettings()).toEqual({ strictness: { salary: "strict", workstyle: "loose" } });
  });
  it("JSON が壊れていたり null・文字列でも既定値", () => {
    for (const raw of ["{broken", "null", '"x"', "[]"]) {
      localStorage.setItem(SETTINGS_KEY, raw);
      expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    }
  });
});
