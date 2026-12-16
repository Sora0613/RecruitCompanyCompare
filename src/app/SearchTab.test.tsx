// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { makeCompany } from "../core/test-helpers";
import { SearchTab } from "./SearchTab";

afterEach(() => cleanup());

const companies = [
  makeCompany({ edinetCode: "E1", name: "アルファ株式会社", nameKana: "アルファ", secCode: "1001", industry: "情報・通信業" }),
  makeCompany({ edinetCode: "E2", name: "ベータ株式会社", nameKana: "ベータ", secCode: null, industry: "銀行業" }),
];

describe("SearchTab", () => {
  it("未入力では候補も「見つかりませんでした」も出ない", () => {
    render(<SearchTab companies={companies} onSelect={() => {}} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText(/見つかりませんでした/)).not.toBeInTheDocument();
  });
  it("空白だけの入力も未入力扱い（全角空白含む）", async () => {
    const user = userEvent.setup();
    render(<SearchTab companies={companies} onSelect={() => {}} />);
    await user.type(screen.getByRole("searchbox"), "  　 ");
    expect(screen.queryByText(/見つかりませんでした/)).not.toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
  it("該当なしなら案内文を出す", async () => {
    const user = userEvent.setup();
    render(<SearchTab companies={companies} onSelect={() => {}} />);
    await user.type(screen.getByRole("searchbox"), "存在しない会社");
    expect(screen.getByText(/見つかりませんでした/)).toBeInTheDocument();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
  it("会社が0社でも検索して落ちず、案内文を出す", async () => {
    const user = userEvent.setup();
    render(<SearchTab companies={[]} onSelect={() => {}} />);
    await user.type(screen.getByRole("searchbox"), "あ");
    expect(screen.getByText(/見つかりませんでした/)).toBeInTheDocument();
  });
  it("証券コードがある会社は「業種・コード」、ない会社は業種のみ表示する", async () => {
    const user = userEvent.setup();
    render(<SearchTab companies={companies} onSelect={() => {}} />);
    const box = screen.getByRole("searchbox");
    await user.type(box, "アルファ");
    expect(screen.getByRole("button", { name: /アルファ/ })).toHaveTextContent("情報・通信業・1001");
    await user.clear(box);
    await user.type(box, "ベータ");
    expect(screen.getByRole("button", { name: /ベータ/ })).toHaveTextContent(/^ベータ株式会社銀行業$/);
  });
  it("候補を押すとその会社が onSelect に渡る", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(<SearchTab companies={companies} onSelect={onSelect} />);
    await user.type(screen.getByRole("searchbox"), "ベータ");
    await user.click(screen.getByRole("button", { name: /ベータ/ }));
    expect(onSelect).toHaveBeenCalledWith(companies[1]);
  });
  it("入力を消すと候補も案内文も消える", async () => {
    const user = userEvent.setup();
    render(<SearchTab companies={companies} onSelect={() => {}} />);
    const box = screen.getByRole("searchbox");
    await user.type(box, "アルファ");
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await user.clear(box);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText(/見つかりませんでした/)).not.toBeInTheDocument();
  });
  it("全角の証券コード入力でも探せる", async () => {
    const user = userEvent.setup();
    render(<SearchTab companies={companies} onSelect={() => {}} />);
    await user.type(screen.getByRole("searchbox"), "１００１");
    expect(screen.getByRole("button", { name: /アルファ/ })).toBeInTheDocument();
  });
});
