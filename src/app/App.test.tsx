// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach } from "vitest";
import { App } from "./App";
import { SETTINGS_KEY } from "./settings";
import { makeDataset } from "./testData";
import type { Dataset } from "../core";

function mockDataset(ds: Dataset) {
  globalThis.fetch = vi.fn(async () => ({ ok: true, json: async () => ds }) as Response) as unknown as typeof fetch;
}
function mockFetch(ok: boolean, isMock = true) {
  if (ok) return mockDataset(makeDataset(isMock));
  globalThis.fetch = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }) as Response) as unknown as typeof fetch;
}
function goto(hash: string) {
  history.replaceState(null, "", hash);
}

beforeEach(() => {
  localStorage.clear();
  goto("#/");
});
afterEach(() => cleanup());

async function openJudgment(name: string) {
  const user = userEvent.setup();
  render(<App />);
  await user.type(await screen.findByRole("searchbox"), name);
  await user.click(await screen.findByRole("link", { name: new RegExp(name) }));
  await screen.findByTestId("verdict");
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
  it("companies が配列でないデータは読み込み失敗として扱う", async () => {
    mockDataset({ ...makeDataset(), companies: "x" } as unknown as Dataset);
    render(<App />);
    expect(await screen.findByText(/データを読み込めませんでした/)).toBeInTheDocument();
  });
  it("null のデータも読み込み失敗として扱う", async () => {
    mockDataset(null as unknown as Dataset);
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
    expect(screen.getByText("このアプリについて")).toBeInTheDocument();
    expect(screen.getByText(/金融庁・経済産業省・厚生労働省および掲載企業とは関係ありません/)).toBeInTheDocument();
    expect(screen.getByText(/いかなる損害についても、作成者は責任を負いません/)).toBeInTheDocument();
  });
  it("isMock でなければバナーは出ない", async () => {
    mockFetch(true, false);
    render(<App />);
    await screen.findByRole("searchbox");
    expect(screen.queryByText(/サンプルデータ（架空の会社）です/)).not.toBeInTheDocument();
  });
  it("データ作成日は JST の日付で表示する", async () => {
    mockDataset({ ...makeDataset(), generatedAt: "2026-12-15T16:00:00Z" });
    render(<App />);
    expect(await screen.findByText(/データ作成日：2026年12月16日/)).toBeInTheDocument();
  });
});

describe("絵文字を使わない", () => {
  it("検索・判定・一覧・設定のどの画面にも絵文字がない", async () => {
    mockFetch(true);
    const emoji = /\p{Extended_Pictographic}/u;
    const user = await openJudgment("ゼータ");
    expect(document.body.textContent).not.toMatch(emoji);
    goto("#/list?ok=0");
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    await screen.findAllByTestId("company-row");
    expect(document.body.textContent).not.toMatch(emoji);
    await user.click(screen.getByRole("link", { name: /基準の設定/ }));
    await screen.findByRole("group", { name: "平均年収" });
    expect(document.body.textContent).not.toMatch(emoji);
  });
});

describe("会社をさがす", () => {
  it("検索で候補が出て、選ぶと判定画面になり URL が変わる", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    expect(location.hash).toBe("#/company/T00003");
    expect(screen.getByRole("heading", { name: /ガンマ株式会社/ })).toBeInTheDocument();
    expect(screen.getByText(/4項目中 \d項目が基準内/)).toBeInTheDocument();
    for (const label of ["平均年収", "純損益", "勤続・育休", "公表事案"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText(/有価証券報告書（2026年3月期）/)).toBeInTheDocument();
    expect(screen.getByText(/gBizINFO（2026年12月1日取得）/)).toBeInTheDocument();
    expect(screen.getByText(/厚生労働省 公表事案（2026年11月30日掲載）/)).toBeInTheDocument();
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
    expect(await screen.findByRole("link", { name: /ベータ/ })).toBeInTheDocument();
  });
  it("業種・都道府県が空なら括弧を出さない", async () => {
    mockFetch(true);
    const ds = makeDataset();
    ds.companies[2] = { ...ds.companies[2]!, industry: "", prefecture: null };
    mockDataset(ds);
    goto("#/company/T00003");
    render(<App />);
    await screen.findByTestId("verdict");
    expect(screen.queryByText(/（.*）/, { selector: ".meta" })).not.toBeInTheDocument();
  });
  it("公的データに無い項目の案内を常に表示する", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    expect(
      screen.getByText("年間休日・残業時間・有給取得率は公的な一括データが無いため、確認項目に含めていません。各社の採用ページでご確認ください"),
    ).toBeInTheDocument();
  });
  it("連結従業員がある場合はグループ全体の従業員数を表示する", async () => {
    const ds = makeDataset();
    ds.companies[2] = { ...ds.companies[2]!, employees: 1000, consolidatedEmployees: 7341 };
    mockDataset(ds);
    await openJudgment("ガンマ");
    expect(screen.getByText("従業員 7,341人（グループ全体）")).toBeInTheDocument();
  });
  it("連結が無ければ単体の従業員数を表示する", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    expect(screen.getByText("従業員 1,000人")).toBeInTheDocument();
  });
  it("従業員数が全く無ければ従業員の行を出さない", async () => {
    const ds = makeDataset();
    ds.companies[2] = { ...ds.companies[2]!, employees: null, consolidatedEmployees: null };
    mockDataset(ds);
    await openJudgment("ガンマ");
    expect(screen.queryByText(/^従業員 /)).not.toBeInTheDocument();
  });
  it("判定が企業の評価ではない旨の注記を常に表示する", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    expect(
      screen.getByText("表示は、あなたが選んだ基準に公開データの数値が当てはまるかを機械的に確認したものです。企業の評価・推奨・批判ではありません。"),
    ).toBeInTheDocument();
  });
  it("一覧画面にも短い注意書きを表示する", async () => {
    mockFetch(true);
    goto("#/list");
    render(<App />);
    await screen.findByRole("checkbox", { name: /すべての項目が基準内/ });
    expect(screen.getByText(/企業の評価・推奨・批判ではありません/)).toBeInTheDocument();
  });
  it("連結が単体の3倍以上なら持株会社の注記を出す", async () => {
    const ds = makeDataset();
    ds.companies[2] = { ...ds.companies[2]!, employees: 1000, consolidatedEmployees: 3000 };
    mockDataset(ds);
    await openJudgment("ガンマ");
    expect(
      screen.getByText("平均年収・平均年齢・勤続年数は本社（提出会社）の社員の数値です。グループ会社の実態とは異なる場合があります"),
    ).toBeInTheDocument();
  });
  it("連結が3倍未満なら持株会社の注記を出さない", async () => {
    const ds = makeDataset();
    ds.companies[2] = { ...ds.companies[2]!, employees: 1000, consolidatedEmployees: 2999 };
    mockDataset(ds);
    await openJudgment("ガンマ");
    expect(screen.queryByText(/本社（提出会社）の社員の数値/)).not.toBeInTheDocument();
  });
  it("連結なし・単体が0人でも注記を出さない", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    expect(screen.queryByText(/本社（提出会社）の社員の数値/)).not.toBeInTheDocument();
  });
  it("業種・都道府県があれば括弧つきで出す", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    expect(screen.getByText(/（.+・東京都）/, { selector: ".meta" })).toBeInTheDocument();
  });
  it("法令違反の公表事案を事実のまま表示し、所在地と注記を出す", async () => {
    const ds = makeDataset();
    ds.companies[5] = {
      ...ds.companies[5]!,
      violations: [
        { publishedDate: "2026-10-15", bureau: "大阪労働局", law: "労働基準法第32条", summary: "違法な時間外労働", location: "大阪府大阪市（架空）" },
        { publishedDate: "2026-03-01", bureau: "東京労働局", law: "労働基準法第24条", summary: "賃金不払" },
      ],
    };
    mockDataset(ds);
    await openJudgment("ゼータ");
    expect(screen.getByText(/厚生労働省「労働基準関係法令違反に係る公表事案」に掲載あり（2026年10月公表・大阪労働局）/)).toBeInTheDocument();
    expect(screen.getByText(/内容は公表資料の記載を転記したものです。公表期間（公表日から概ね1年）を過ぎた事案は含みません。/)).toBeInTheDocument();
    expect(screen.getByText(/労働基準法第32条/)).toBeInTheDocument();
    expect(screen.getByText(/違法な時間外労働/)).toBeInTheDocument();
    expect(screen.getByText("所在地：大阪府大阪市（架空）")).toBeInTheDocument();
    expect(screen.getAllByText(/所在地：/)).toHaveLength(1);
    expect(
      screen.getByText(/社名が一致し、所在地が本社と同じ都道府県であるか、事業場名から当社の拠点と確認できる事案のみ表示しています。そのため、該当する事案がすべて表示されているとは限りません。/),
    ).toBeInTheDocument();
    expect(screen.getByTestId("verdict")).toHaveTextContent("確認事項あり");
    // 日付順（新しい順）
    const items = screen.getAllByTestId("violation-item").map((e) => e.textContent ?? "");
    expect(items[0]).toMatch(/2026年10月/);
    expect(items[1]).toMatch(/2026年3月/);
  });
  it("公表事案がなければ注記も出さない", async () => {
    mockFetch(true);
    await openJudgment("ベータ");
    expect(screen.queryByText(/事業場単位の公表のため/)).not.toBeInTheDocument();
  });
  it("確認しておきたい点があれば「確認しておきたい点（公開データより）」を出す", async () => {
    const ds = makeDataset();
    ds.companies[2] = { ...ds.companies[2]!, employees: 50 };
    mockDataset(ds);
    await openJudgment("ガンマ");
    expect(screen.getByText("確認しておきたい点（公開データより）")).toBeInTheDocument();
    expect(screen.getByText(/従業員数が100人未満/)).toBeInTheDocument();
  });
  it("確認しておきたい点がなければ出さない", async () => {
    mockFetch(true);
    await openJudgment("ベータ");
    expect(screen.queryByText("確認しておきたい点（公開データより）")).not.toBeInTheDocument();
  });
});

describe("ブラウザの戻る", () => {
  it("もどるボタンで検索に戻り、検索語が残る", async () => {
    mockFetch(true);
    const user = await openJudgment("ガンマ");
    await user.click(screen.getByRole("button", { name: "もどる" }));
    expect(await screen.findByRole("searchbox")).toHaveValue("ガンマ");
    expect(location.hash).toBe("#/");
    expect(await screen.findByRole("link", { name: /ガンマ/ })).toBeInTheDocument();
  });
  it("ブラウザの戻る（history.back）でも検索に戻る", async () => {
    mockFetch(true);
    await openJudgment("ガンマ");
    act(() => history.back());
    expect(await screen.findByRole("searchbox")).toHaveValue("ガンマ");
  });
  it("直リンクで開いた判定画面は、もどるでトップへ行く", async () => {
    mockFetch(true);
    goto("#/company/T00002");
    const user = userEvent.setup();
    render(<App />);
    await screen.findByTestId("verdict");
    await user.click(screen.getByRole("button", { name: "もどる" }));
    expect(await screen.findByRole("searchbox")).toBeInTheDocument();
    expect(location.hash).toBe("#/");
  });
  it("存在しない会社コードは「見つかりませんでした」とトップへのリンク", async () => {
    mockFetch(true);
    goto("#/company/NOPE");
    render(<App />);
    expect(await screen.findByText(/見つかりませんでした/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /トップ/ })).toHaveAttribute("href", "#/");
  });
  it("一覧の絞り込みは URL に載り、判定画面から戻っても残る", async () => {
    mockFetch(true);
    goto("#/list");
    const user = userEvent.setup();
    render(<App />);
    await screen.findAllByTestId("company-row");
    await user.click(screen.getByRole("checkbox", { name: /すべての項目が基準内の会社だけ表示/ }));
    await user.selectOptions(screen.getByLabelText("都道府県"), "大阪府");
    expect(location.hash).toBe("#/list?prefecture=%E5%A4%A7%E9%98%AA%E5%BA%9C&ok=0");
    await user.click(within(screen.getByTestId("company-row")).getByRole("link"));
    await screen.findByTestId("verdict");
    expect(screen.getByRole("heading", { name: /ゼータ/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "もどる" }));
    await waitFor(() => expect(screen.getByLabelText("都道府県")).toHaveValue("大阪府"));
    expect(screen.getByRole("checkbox", { name: /すべての項目が基準内の会社だけ表示/ })).not.toBeChecked();
    expect(screen.getAllByTestId("company-row")).toHaveLength(1);
  });
  it("絞り込みの変更は履歴を積まない", async () => {
    mockFetch(true);
    goto("#/list");
    const user = userEvent.setup();
    render(<App />);
    await screen.findAllByTestId("company-row");
    const before = history.length;
    await user.selectOptions(screen.getByLabelText("業種"), "銀行業");
    expect(history.length).toBe(before);
  });
});

describe("条件に合う会社", () => {
  async function openList() {
    mockFetch(true);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("searchbox");
    await user.click(screen.getByRole("link", { name: "条件に合う会社" }));
    await screen.findByRole("checkbox", { name: /すべての項目が基準内の会社だけ表示/ });
    return user;
  }
  const names = () => screen.queryAllByTestId("company-row").map((el) => el.textContent ?? "");

  it("条件クリアだけを score 降順で表示する（初期オン）", async () => {
    await openList();
    expect(location.hash).toBe("#/list");
    const rows = names();
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((t) => /条件クリア/.test(t))).toBe(true);
    expect(rows.some((t) => /ゼータ/.test(t))).toBe(false);
    const i = rows.findIndex((t) => /イプシロン/.test(t));
    const j = rows.findIndex((t) => /デルタ/.test(t));
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i).toBeLessThan(j);
  });
  it("チェックを外すと全社が出て、確認事項ありは最後", async () => {
    const user = await openList();
    await user.click(screen.getByRole("checkbox", { name: /すべての項目が基準内の会社だけ表示/ }));
    const rows = names();
    expect(rows).toHaveLength(7);
    expect(rows[rows.length - 1]).toMatch(/ゼータ/);
    expect(rows[0]).toMatch(/\d\/4/);
  });
  it("業種・都道府県で絞り込める", async () => {
    const user = await openList();
    await user.click(screen.getByRole("checkbox", { name: /すべての項目が基準内の会社だけ表示/ }));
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
    await user.click(within(screen.getAllByTestId("company-row")[0]!).getByRole("link"));
    expect(await screen.findByTestId("verdict")).toBeInTheDocument();
  });
});

describe("設定", () => {
  const openSettings = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("link", { name: /基準の設定/ }));

  it("きびしさを変えると判定が変わり localStorage に保存される", async () => {
    mockFetch(true);
    const user = await openJudgment("ガンマ");
    const salaryRow = () => screen.getByTestId("criterion-salary");
    expect(salaryRow()).toHaveTextContent("基準内");
    await openSettings(user);
    expect(location.hash).toBe("#/settings");
    const group = await screen.findByRole("group", { name: "平均年収" });
    await user.click(within(group).getByRole("button", { name: "きびしめ" }));
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!).strictness.salary).toBe("strict");
    await user.click(screen.getByRole("button", { name: "もどる" }));
    await screen.findByTestId("verdict");
    expect(salaryRow()).toHaveTextContent("基準外");
  });
  it("設定は安定を含まず、保存値を復元する", async () => {
    localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({ strictness: { salary: "strict", holiday: "normal", stability: "normal", tenure: "normal", workstyle: "loose" } }),
    );
    mockFetch(true);
    const user = userEvent.setup();
    render(<App />);
    await screen.findByRole("searchbox");
    await openSettings(user);
    expect(screen.queryByRole("group", { name: "純損益" })).not.toBeInTheDocument();
    const g = await screen.findByRole("group", { name: "平均年収" });
    expect(within(g).getByRole("button", { name: "きびしめ" })).toHaveAttribute("aria-pressed", "true");
    const w = screen.getByRole("group", { name: "勤続・育休" });
    expect(within(w).getByRole("button", { name: "ゆるめ" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("group", { name: "休み" })).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "定着" })).not.toBeInTheDocument();
  });
  it("設定画面は #/settings の直リンクで開ける", async () => {
    mockFetch(true);
    goto("#/settings");
    render(<App />);
    expect(await screen.findByRole("group", { name: "平均年収" })).toBeInTheDocument();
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
    await screen.findByRole("searchbox");
    await openSettings(user);
    const g = await screen.findByRole("group", { name: "平均年収" });
    await user.click(within(g).getByRole("button", { name: "ゆるめ" }));
    expect(within(g).getByRole("button", { name: "ゆるめ" })).toHaveAttribute("aria-pressed", "true");
    spy.mockRestore();
  });
});
