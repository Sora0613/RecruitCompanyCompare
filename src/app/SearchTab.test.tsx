// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { Company } from "../core";
import { makeCompany } from "../core/test-helpers";
import { SearchTab } from "./SearchTab";

afterEach(() => cleanup());

const companies = [
  makeCompany({ edinetCode: "E1", name: "アルファ株式会社", nameKana: "アルファ", secCode: "1001", industry: "情報・通信業" }),
  makeCompany({ edinetCode: "E2", name: "ベータ株式会社", nameKana: "ベータ", secCode: null, industry: "銀行業" }),
];

function Harness({ list = companies, initial = "" }: { list?: Company[]; initial?: string }) {
  const [q, setQ] = useState(initial);
  return <SearchTab companies={list} query={q} onQueryChange={setQ} />;
}

describe("SearchTab", () => {
  it("未入力では候補も「見つかりませんでした」も出ない", () => {
    render(<Harness />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText(/見つかりませんでした/)).not.toBeInTheDocument();
  });
  it("空白だけの入力も未入力扱い（全角空白含む）", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole("searchbox"), "  　 ");
    expect(screen.queryByText(/見つかりませんでした/)).not.toBeInTheDocument();
  });
  it("該当なしなら案内文を出す", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole("searchbox"), "存在しない会社");
    expect(await screen.findByText(/見つかりませんでした/)).toBeInTheDocument();
  });
  it("会社が0社でも検索して落ちない", async () => {
    const user = userEvent.setup();
    render(<Harness list={[]} />);
    await user.type(screen.getByRole("searchbox"), "あ");
    expect(await screen.findByText(/見つかりませんでした/)).toBeInTheDocument();
  });
  it("証券コードがある会社は「業種・コード」、ない会社は業種のみ表示する", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole("searchbox");
    await user.type(box, "アルファ");
    expect(await screen.findByRole("link", { name: /アルファ/ })).toHaveTextContent("情報・通信業・1001");
    await user.clear(box);
    await user.type(box, "ベータ");
    expect(await screen.findByRole("link", { name: /ベータ/ })).toHaveTextContent(/^ベータ株式会社銀行業$/);
  });
  it("候補は判定画面へのリンクになる", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole("searchbox"), "ベータ");
    expect(await screen.findByRole("link", { name: /ベータ/ })).toHaveAttribute("href", "#/company/E2");
  });
  it("入力を消すと候補も案内文も消える", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const box = screen.getByRole("searchbox");
    await user.type(box, "アルファ");
    expect(await screen.findAllByRole("link")).toHaveLength(1);
    await user.clear(box);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(screen.queryByText(/見つかりませんでした/)).not.toBeInTheDocument();
  });
  it("全角の証券コード入力でも探せる", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole("searchbox"), "１００１");
    expect(await screen.findByRole("link", { name: /アルファ/ })).toBeInTheDocument();
  });
  it("渡された検索語を入力欄に反映する", () => {
    render(<Harness initial="ベータ" />);
    expect(screen.getByRole("searchbox")).toHaveValue("ベータ");
  });
});
