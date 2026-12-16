import { useEffect, useMemo, useState } from "react";
import { createJudgeContext, judgeCompany } from "../core";
import type { Company, Dataset } from "../core";
import { JudgmentView } from "./JudgmentView";
import { ListTab } from "./ListTab";
import { SearchTab } from "./SearchTab";
import { SettingsPanel } from "./SettingsPanel";
import { formatDate } from "./format";
import { useSettings } from "./settings";

type Tab = "search" | "list";
type Load = { state: "loading" } | { state: "error" } | { state: "ready"; data: Dataset };

export function App() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [tab, setTab] = useState<Tab>("search");
  const [selected, setSelected] = useState<Company | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setStrictness] = useSettings();

  useEffect(() => {
    let alive = true;
    fetch("./data/companies.json")
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<Dataset>;
      })
      .then((data) => alive && setLoad({ state: "ready", data }))
      .catch(() => alive && setLoad({ state: "error" }));
    return () => {
      alive = false;
    };
  }, []);

  const data = load.state === "ready" ? load.data : null;
  const ctx = useMemo(() => (data ? createJudgeContext(data.companies, settings) : null), [data, settings]);

  let body;
  if (load.state === "loading") body = <p className="status">読み込み中です…</p>;
  else if (load.state === "error" || !data || !ctx)
    body = (
      <p className="status error" role="alert">
        データを読み込めませんでした。通信状態を確認して、ページを開き直してください。
      </p>
    );
  else if (showSettings)
    body = (
      <SettingsPanel settings={settings} onChange={setStrictness} onClose={() => setShowSettings(false)} />
    );
  else if (selected)
    body = (
      <JudgmentView
        company={selected}
        judgment={judgeCompany(selected, ctx)}
        mhlwAsOf={data.mhlwAsOf}
        onBack={() => setSelected(null)}
      />
    );
  else
    body = (
      <>
        <div role="tablist" className="tabs">
          <button role="tab" type="button" aria-selected={tab === "search"} onClick={() => setTab("search")}>
            会社をさがす
          </button>
          <button role="tab" type="button" aria-selected={tab === "list"} onClick={() => setTab("list")}>
            条件に合う会社
          </button>
        </div>
        {tab === "search" ? (
          <SearchTab companies={data.companies} onSelect={setSelected} />
        ) : (
          <ListTab companies={data.companies} ctx={ctx} onSelect={setSelected} />
        )}
      </>
    );

  return (
    <div className="app">
      {data?.isMock && <div className="mock-banner">サンプルデータ（架空の会社）です</div>}
      <header className="header">
        <h1>就活チェッカー</h1>
        {data && !showSettings && (
          <button type="button" className="btn" onClick={() => setShowSettings(true)}>
            ⚙ 判定のきびしさ
          </button>
        )}
      </header>
      <main>{body}</main>
      <footer className="footer">
        <p>公開データに基づく参考情報です。最終判断はご自身で</p>
        {data && <p>データ作成日：{formatDate(data.generatedAt)}</p>}
      </footer>
    </div>
  );
}
