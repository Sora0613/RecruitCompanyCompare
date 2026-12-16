// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createJudgeContext, DEFAULT_SETTINGS } from "../core";
import type { Company } from "../core";
import { makeCompany } from "../core/test-helpers";
import { ListTab } from "./ListTab";
import type { ListFilters } from "./route";

afterEach(() => cleanup());

const good = (i: number, o: Partial<Company> = {}) =>
  makeCompany({
    edinetCode: `E${i}`,
    name: `会社${i}`,
    employees: 1000,
    averageAge: 40,
    averageTenureYears: 10,
    averageAnnualSalaryYen: 5000000 + i * 10000,
    netIncomeHistory: [100, 100, 100],
    goingConcernNote: false,
    overtimeHoursPerMonth: 10,
    paidLeaveRate: 70,
    ...o,
  });

function Harness({ companies }: { companies: Company[] }) {
  const [filters, setFilters] = useState<ListFilters>({ industry: "", prefecture: "", okOnly: true });
  const ctx = createJudgeContext(companies, DEFAULT_SETTINGS);
  return <ListTab companies={companies} ctx={ctx} filters={filters} onFiltersChange={setFilters} />;
}
function setup(companies: Company[]) {
  render(<Harness companies={companies} />);
  return { user: userEvent.setup() };
}
const rows = () => screen.queryAllByTestId("company-row").map((e) => e.textContent ?? "");
const uncheckOk = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole("checkbox", { name: /応募OKだけ表示/ }));

describe("ListTab", () => {
  it("会社が0社なら0社と案内文を出し、選択肢は「すべて」だけ", () => {
    setup([]);
    expect(screen.getByText("0社")).toBeInTheDocument();
    expect(screen.getByText(/条件に合う会社がありません/)).toBeInTheDocument();
    expect(screen.getByLabelText("業種")).toHaveLength(1);
    expect(screen.getByLabelText("都道府県")).toHaveLength(1);
  });
  it("応募OKが0件のときは、条件つきになる理由と外し方を案内する", async () => {
    const bad = makeCompany({ edinetCode: "B1", name: "データなし商事", industry: "電気機器" });
    const { user } = setup([bad]);
    expect(rows()).toEqual([]);
    expect(screen.getByText(/条件に合う会社がありません/)).toBeInTheDocument();
    expect(
      screen.getByText(
        "データが足りず判定できない項目がある会社は「条件つきでOK」になります。チェックを外すと表示されます",
      ),
    ).toBeInTheDocument();
    await uncheckOk(user);
    expect(rows()).toHaveLength(1);
    expect(screen.queryByText(/条件つきでOK」になります/)).not.toBeInTheDocument();
  });
  it("会社が0社のときは応募OK案内を出さない", () => {
    setup([]);
    expect(screen.queryByText(/条件つきでOK」になります/)).not.toBeInTheDocument();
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
    await user.selectOptions(screen.getByLabelText("都道府県"), "");
    expect(rows()).toHaveLength(1);
  });
  it("都道府県が null の会社は選択肢に出ず、行には県名が付かない", async () => {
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
  it("おすすめ度（score）の高い順に並ぶ", async () => {
    const { user } = setup([good(1), good(3), good(2)]);
    await uncheckOk(user);
    expect(rows().map((t) => /会社(\d)/.exec(t)![1])).toEqual(["3", "2", "1"]);
  });
  it("行は判定画面へのリンク", () => {
    setup([good(1)]);
    expect(within(screen.getByTestId("company-row")).getByRole("link")).toHaveAttribute("href", "#/company/E1");
  });
  it("最初は50件だけ表示し、もっと見るで50件ずつ増える", async () => {
    const cs = Array.from({ length: 120 }, (_, i) => good(i + 1));
    const { user } = setup(cs);
    await uncheckOk(user);
    expect(screen.getByText("120社")).toBeInTheDocument();
    expect(rows()).toHaveLength(50);
    await user.click(screen.getByRole("button", { name: /もっと見る/ }));
    expect(rows()).toHaveLength(100);
    await user.click(screen.getByRole("button", { name: /もっと見る/ }));
    expect(rows()).toHaveLength(120);
    expect(screen.queryByRole("button", { name: /もっと見る/ })).not.toBeInTheDocument();
  });
  it("50件以下ならもっと見るは出ない", () => {
    setup([good(1), good(2)]);
    expect(screen.queryByRole("button", { name: /もっと見る/ })).not.toBeInTheDocument();
  });
  it("絞り込みを変えると表示件数は50件に戻る", async () => {
    const cs = Array.from({ length: 120 }, (_, i) => good(i + 1, { industry: i < 100 ? "銀行業" : "電気機器" }));
    const { user } = setup(cs);
    await uncheckOk(user);
    await user.click(screen.getByRole("button", { name: /もっと見る/ }));
    expect(rows()).toHaveLength(100);
    await user.selectOptions(screen.getByLabelText("業種"), "銀行業");
    expect(rows()).toHaveLength(50);
  });
});
