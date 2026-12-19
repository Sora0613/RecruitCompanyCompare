import { Search } from "lucide-react";
import { useDeferredValue, useMemo } from "react";
import { createSearchIndex, searchIndex } from "../core";
import type { Company } from "../core";
import { CompanyRow } from "./components/CompanyRow";

interface Props {
  companies: Company[];
  query: string;
  onQueryChange: (q: string) => void;
}

export function SearchTab({ companies, query, onQueryChange }: Props) {
  const index = useMemo(() => createSearchIndex(companies), [companies]);
  const deferred = useDeferredValue(query);
  const results = useMemo(() => (deferred.trim() ? searchIndex(index, deferred) : []), [index, deferred]);
  return (
    <section>
      <label htmlFor="q" className="label">
        会社をさがす
      </label>
      <div className="search-box">
        <Search size={20} aria-hidden="true" />
        <input
          id="q"
          type="search"
          className="search"
          placeholder="会社名 または 証券コード"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          autoComplete="off"
        />
      </div>
      {deferred.trim() && results.length === 0 && <p className="note">見つかりませんでした。別の言葉で試してください。</p>}
      <ul className="list">
        {results.map((c) => (
          <CompanyRow key={c.edinetCode} company={c} meta={`${c.industry}${c.secCode ? `・${c.secCode}` : ""}`} />
        ))}
      </ul>
    </section>
  );
}
