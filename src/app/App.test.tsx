// @vitest-environment jsdom
import { render, screen, within, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach } from "vitest";
import { App } from "./App";
import { SETTINGS_KEY } from "./settings";
import { makeDataset } from "./testData";

function mockFetch(ok: boolean, isMock = true) {
  globalThis.fetch = vi.fn(async () =>
    ok
      ? ({ ok: true, json: async () => makeDataset(isMock) } as Response)
      : ({ ok: false, status: 500, json: async () => ({}) } as Response),
  ) as unknown as typeof fetch;
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => cleanup());

async function openJudgment(name: string) {
  const user = userEvent.setup();
  render(<App />);
  await user.type(await screen.findByRole("searchbox"), name);
  await user.click(await screen.findByRole("button", { name: new RegExp(name) }));
  return user;
}

describe("読み込み", () => {
  it("読み込み中の表示が出る", () => {
    mockFetch(true);
    render(<App />);
    expect(screen.getByText(/読み込み中/)).toBeInTheDocument();
  });
  it("失敗時にエラーを表示する", async () => {
    mockFetch(false);
    render(<App />);
    expect(await screen.findByText(/データを読み込めませんでした/)).toBeInTheDocument();
  });
  it("相対パスで fetch する", async () => {
    mockFetch(true);
    render(<App />);
    await screen.findByRole("searchbox");
    expect(globalThis.fetch).toHaveBeenCalledWith("./data/companies.json");
  });
});

describe("バナー・フッター", () => {
  it("isMock ならサンプルバナーが出る", async () => {
    mockFetch(true, true);
    render(<App />);
    expect(await screen.findByText(/サンプルデータ（架空の会社）です/)).toBeInTheDocument();
    expect(screen.getByText(/公開データに基づく参考情報です。最終判断はご自身で/)).toBeInTheDocument();
    expect(screen.getByText(/2026年12月16日/)).toBeInTheDocument();
  });
  it("isMock でなければバナーは出ない", async () => {
    mockFetch(true, false);
    render(<App />);
    await screen.findByRole("searchbox");
    expect(screen.queryByText(/サンプルデータ（架空の会社）です/)).not.toBeInTheDocument();
  });
});

describe("会社をさがす", () => {
  it("検索で候補が出て、選ぶと判定画面になる", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    expect(screen.getByRole("heading", { name: /ガンマ株式会社/ })).toBeInTheDocument();
    expect(screen.getByTestId("verdict")).toBeInTheDocument();
    expect(screen.getByText(/条件 \d\/5 クリア/)).toBeInTheDocument();
    for (const label of ["給与", "休み", "安定", "定着", "法令違反"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText(/有価証券報告書（2026年3月期）/)).toBeInTheDocument();
    expect(screen.getByText(/gBizINFO（2026年12月1日取得）/)).toBeInTheDocument();
    expect(screen.getByText(/厚労省 公表事案（2026年11月30日掲載）/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /EDINET/ })).toHaveAttribute(
      "href",
      "https://disclosure2.edinet-fsa.go.jp/",
    );
  });
  it("証券コードでも探せる", async () => {
    mockFetch(true);
    const user = userEvent.setup();
    render(<App />);
    await user.type(await screen.findByRole("searchbox"), "1002");
    expect(await screen.findByRole("button", { name: /ベータ/ })).toBeInTheDocument();
  });
  it("もどるで検索に戻る", async () => {
    mockFetch(true);
    const user = await openJudgment("ガンマ");
    await user.click(screen.getByRole("button", { name: "もどる" }));
    expect(screen.getByRole("searchbox")).toBeInTheDocument();
  });
  it("法令違反の公表事案を事実のまま表示する", async () => {
    mockFetch(true);
    await openJudgment("ゼータ");
    expect(screen.getByText(/厚労省の公表事案に掲載あり（2026年10月公表・大阪労働局）/)).toBeInTheDocument();
    expect(screen.getByText(/労働基準法第32条/)).toBeInTheDocument();
    expect(screen.getByText(/違法な時間外労働/)).toBeInTheDocument();
    expect(screen.getByTestId("verdict")).toHaveTextContent("要注意");
  });
  it("赤旗があれば「気をつけたい点」を出す", async () => {
    mockFetch(true);
    const ds = makeDataset();
    ds.companies[2] = { ...ds.companies[2]!, employees: 50 };
    globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ds }) as Response) as unknown as typeof fetch;
    await openJudgment("ガンマ");
    expect(screen.getByText("気をつけたい点")).toBeInTheDocument();
    expect(screen.getByText(/従業員が100人未満/)).toBeInTheDocument();
  });
  it("赤旗がなければ出さない", async () => {
    mockFetch(true);
    await openJudgment("ベータ");
    expect(screen.queryByText("気をつけたい点")).not.toBeInTheDocument();
  });
});

describe("条件に合う会社", () => {
  async function openList() {
    mockFetch(true);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("searchbox");
    await user.click(screen.getByRole("tab", { name: "条件に合う会社" }));
    return user;
  }
  const names = () =>
    screen.queryAllByTestId("company-row").map((el) => el.textContent ?? "");

  it("応募OKだけを score 降順で表示する（初期オン）", async () => {
    await openList();
    const rows = names();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((t) => /応募OK/.test(t))).toBe(true);
    expect(rows.some((t) => /ゼータ/.test(t))).toBe(false);
    // 給与が高い順（イプシロン が ガンマ より先）
    const i = rows.findIndex((t) => /イプシロン/.test(t));
    const j = rows.findIndex((t) => /デルタ/.test(t));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(j);
  });
  it("チェックを外すと全社が出て、要注意は最後", async () => {
    const user = await openList();
    await user.click(screen.getByRole("checkbox", { name: /応募OKだけ表示/ }));
    const rows = names();
    expect(rows).toHaveLength(7);
    expect(rows[rows.length - 1]).toMatch(/ゼータ/);
    expect(rows[0]).toMatch(/\d\/5/);
  });
  it("業種・都道府県で絞り込める", async () => {
    const user = await openList();
    await user.click(screen.getByRole("checkbox", { name: /応募OKだけ表示/ }));
    await user.selectOptions(screen.getByLabelText("業種"), "銀行業");
    expect(names()).toHaveLength(1);
    expect(names()[0]).toMatch(/ヒツジ銀行/);
    await user.selectOptions(screen.getByLabelText("業種"), "");
    await user.selectOptions(screen.getByLabelText("都道府県"), "大阪府");
    expect(names()).toHaveLength(1);
    expect(names()[0]).toMatch(/ゼータ/);
  });
  it("行をタップすると判定画面が開く", async () => {
    const user = await openList();
    await user.click(within(screen.getAllByTestId("company-row")[0]!).getByRole("button"));
    expect(screen.getByTestId("verdict")).toBeInTheDocument();
  });
});

describe("設定", () => {
  it("きびしさを変えると判定が変わり localStorage に保存される", async () => {
    mockFetch(true);
    const user = await openJudgment("ガンマ");
    const salaryRow = () => screen.getByTestId("criterion-salary");
    expect(salaryRow()).toHaveTextContent("✅");
    await user.click(screen.getByRole("button", { name: /判定のきびしさ/ }));
    const group = screen.getByRole("group", { name: "給与" });
    await user.click(within(group).getByRole("button", { name: "きびしめ" }));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).strictness.salary).toBe("strict");
    await user.click(screen.getByRole("button", { name: "とじる" }));
    expect(salaryRow()).toHaveTextContent("❌");
  });
  it("設定は安定を含まず、保存値を復元する", async () => {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ strictness: { salary: "strict", holiday: "normal", stability: "normal", tenure: "normal" } }),
    );
    mockFetch(true);
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: /判定のきびしさ/ }));
    expect(screen.queryByRole("group", { name: "安定" })).not.toBeInTheDocument();
    const g = screen.getByRole("group", { name: "給与" });
    expect(within(g).getByRole("button", { name: "きびしめ" })).toHaveAttribute("aria-pressed", "true");
  });
  it("localStorage が壊れていても動く", async () => {
    localStorage.setItem(SETTINGS_KEY, "{broken");
    mockFetch(true);
    render(<App />);
    expect(await screen.findByRole("searchbox")).toBeInTheDocument();
  });
  it("保存に失敗しても動く", async () => {
    mockFetch(true);
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    const user = userEvent.setup();
    render(<App />);
    await user.click(await screen.findByRole("button", { name: /判定のきびしさ/ }));
    await user.click(within(screen.getByRole("group", { name: "給与" })).getByRole("button", { name: "ゆるめ" }));
    expect(within(screen.getByRole("group", { name: "給与" })).getByRole("button", { name: "ゆるめ" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    spy.mockRestore();
  });
});
