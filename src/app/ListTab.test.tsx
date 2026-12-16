// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createJudgeContext, DEFAULT_SETTINGS } from "../core";
import type { Company } from "../core";
import { makeCompany } from "../core/test-helpers";
import { ListTab } from "./ListTab";

afterEach(() => cleanup());

const good = (i: number, o: Partial<Company> = {}) =>
  makeCompany({
    edinetCode: `E${i}`,
    name: `会社${i}`,
    employees: 1000,
    averageAge: 40,
    averageTenureYears: 10,
    averageAnnualSalaryYen: 5000000 + i * 1000000,
    netIncomeHistory: [100, 100, 100],
    goingConcernNote: false,
    overtimeHoursPerMonth: 10,
    paidLeaveRate: 70,
    ...o,
  });

function setup(companies: Company[]) {
  const onSelect = vi.fn();
  const ctx = createJudgeContext(companies, DEFAULT_SETTINGS);
  render(<ListTab companies={companies} ctx={ctx} onSelect={onSelect} />);
  return { onSelect, user: userEvent.setup() };
}
const rows = () => screen.queryAllByTestId("company-row").map((e) => e.textContent ?? "");
const uncheckOk = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("checkbox", { name: /応募OKだけ表示/ }));

describe("ListTab", () => {
  it("会社が0社なら0社と案内文を出し、選択肢は「すべて」だけ", () => {
    setup([]);
    expect(screen.getByText("0社")).toBeInTheDocument();
    expect(screen.getByText(/条件に合う会社がありません/)).toBeInTheDocument();
    expect(screen.getByLabelText("業種")).toHaveLength(1);
    expect(screen.getByLabelText("都道府県")).toHaveLength(1);
  });
  it("応募OKが1社もなければ（初期オンでも）空の案内、チェックを外すと全社が出る", async () => {
    const bad = makeCompany({ edinetCode: "B1", name: "データなし商事", industry: "電気機器" });
    const { user } = setup([bad]);
    expect(rows()).toEqual([]);
    expect(screen.getByText(/条件に合う会社がありません/)).toBeInTheDocument();
    await uncheckOk(user);
    expect(rows()).toHaveLength(1);
    expect(screen.queryByText(/条件に合う会社がありません/)).not.toBeInTheDocument();
  });
  it("業種と都道府県の組み合わせ（AND）で絞り込める", async () => {
    const cs = [
      good(1, { industry: "銀行業", prefecture: "東京都" }),
      good(2, { industry: "銀行業", prefecture: "大阪府" }),
      good(3, { industry: "電気機器", prefecture: "東京都" }),
    ];
    const { user } = setup(cs);
    await uncheckOk(user);
    await user.selectOptions(screen.getByLabelText("業種"), "銀行業");
    expect(rows()).toHaveLength(2);
    await user.selectOptions(screen.getByLabelText("都道府県"), "東京都");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatch(/会社1/);
    expect(screen.getByText("1社")).toBeInTheDocument();
  });
  it("組み合わせの結果が0件なら案内文が出て、「すべて」に戻すと復活する", async () => {
    const cs = [good(1, { industry: "銀行業", prefecture: "東京都" }), good(2, { industry: "電気機器", prefecture: "大阪府" })];
    const { user } = setup(cs);
    await uncheckOk(user);
    await user.selectOptions(screen.getByLabelText("業種"), "銀行業");
    await user.selectOptions(screen.getByLabelText("都道府県"), "大阪府");
    expect(rows()).toEqual([]);
    expect(screen.getByText("0社")).toBeInTheDocument();
    expect(screen.getByText(/条件に合う会社がありません/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("都道府県"), "");
    expect(rows()).toHaveLength(1);
  });
  it("都道府県が null の会社は選択肢に出ず、県の指定で除外され、行には県名が付かない", async () => {
    const cs = [good(1, { prefecture: null }), good(2, { prefecture: "東京都" })];
    const { user } = setup(cs);
    await uncheckOk(user);
    const opts = within(screen.getByLabelText("都道府県")).getAllByRole("option").map((o) => o.textContent);
    expect(opts).toEqual(["すべて", "東京都"]);
    expect(rows().find((t) => /会社1/.test(t))).toMatch(/電気機器(?!・)/);
    await user.selectOptions(screen.getByLabelText("都道府県"), "東京都");
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toMatch(/会社2.*電気機器・東京都/);
  });
  it("業種・都道府県の選択肢は重複を除き並び替えて出す", () => {
    const cs = [
      good(1, { industry: "銀行業", prefecture: "東京都" }),
      good(2, { industry: "銀行業", prefecture: "東京都" }),
      good(3, { industry: "電気機器", prefecture: "大阪府" }),
    ];
    setup(cs);
    expect(within(screen.getByLabelText("業種")).getAllByRole("option")).toHaveLength(3);
    expect(within(screen.getByLabelText("都道府県")).getAllByRole("option")).toHaveLength(3);
  });
  it("おすすめ度（score）の高い順に並ぶ", async () => {
    const { user } = setup([good(1), good(3), good(2)]);
    await uncheckOk(user);
    expect(rows().map((t) => /会社(\d)/.exec(t)![1])).toEqual(["3", "2", "1"]);
  });
  it("行を押すとその会社が onSelect に渡る", async () => {
    const cs = [good(1)];
    const { user, onSelect } = setup(cs);
    await user.click(within(screen.getByTestId("company-row")).getByRole("button"));
    expect(onSelect).toHaveBeenCalledWith(cs[0]);
  });
});
