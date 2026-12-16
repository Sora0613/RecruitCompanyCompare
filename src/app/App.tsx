import { SlidersHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import { createJudgeContext } from "../core";
import { ABOUT_ITEMS, ABOUT_TITLE, FOOTER_NOTE } from "./constants";
import { JudgmentView } from "./JudgmentView";
import { ListTab } from "./ListTab";
import { SearchTab } from "./SearchTab";
import { SettingsPanel } from "./SettingsPanel";
import { formatDate } from "./format";
import { HOME_HASH, listHash, SETTINGS_HASH } from "./route";
import type { ListFilters } from "./route";
import { useDataset } from "./useDataset";
import { useRoute } from "./useRoute";
import { useSettings } from "./settings";

export function App() {
  const load = useDataset();
  const { route, replace, back } = useRoute();
  const [settings, setStrictness] = useSettings();
  // 検索語は画面を行き来しても残す
  const [query, setQuery] = useState("");

  const data = load.state === "ready" ? load.data : null;
  const ctx = useMemo(() => (data ? createJudgeContext(data.companies, settings) : null), [data, settings]);
  const byCode = useMemo(() => new Map(data?.companies.map((c) => [c.edinetCode, c])), [data]);

  let body;
  if (load.state === "loading") body = <p className="status">読み込み中です…</p>;
  else if (!data || !ctx)
    body = (
      <p className="status error" role="alert">
        データを読み込めませんでした。通信状態を確認して、ページを開き直してください。
      </p>
    );
  else if (route.name === "settings") body = <SettingsPanel settings={settings} onChange={setStrictness} onBack={back} />;
  else if (route.name === "company") {
    const company = byCode.get(route.code);
    body = company ? (
      <JudgmentView company={company} ctx={ctx} mhlwAsOf={data.mhlwAsOf} onBack={back} />
    ) : (
      <div className="status">
        <p>見つかりませんでした。</p>
        <a className="btn" href={HOME_HASH}>
          トップへ
        </a>
      </div>
    );
  } else
    body = (
      <>
        <nav className="tabs" aria-label="表示の切り替え">
          <a href={HOME_HASH} aria-current={route.name === "search" ? "page" : undefined}>
            会社をさがす
          </a>
          <a href={listHash({ industry: "", prefecture: "", okOnly: true })} aria-current={route.name === "list" ? "page" : undefined}>
            条件に合う会社
          </a>
        </nav>
        {route.name === "search" ? (
          <SearchTab companies={data.companies} query={query} onQueryChange={setQuery} />
        ) : (
          <ListTab
            companies={data.companies}
            ctx={ctx}
            filters={route.filters}
            onFiltersChange={(f: ListFilters) => replace(listHash(f))}
          />
        )}
      </>
    );

  return (
    <div className="app">
      {data?.isMock && <div className="mock-banner">サンプルデータ（架空の会社）です</div>}
      <header className="header">
        <h1>就活チェッカー</h1>
        {data && route.name !== "settings" && (
          <a className="btn" href={SETTINGS_HASH}>
            <SlidersHorizontal size={18} aria-hidden="true" />
            基準の設定
          </a>
        )}
      </header>
      <main>{body}</main>
      <footer className="footer">
        <p>{FOOTER_NOTE}</p>
        {data && <p>データ作成日：{formatDate(data.generatedAt)}</p>}
        <details className="about">
          <summary>{ABOUT_TITLE}</summary>
          <ul>
            {ABOUT_ITEMS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </details>
      </footer>
    </div>
  );
}
